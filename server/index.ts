import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { MultiAnalyzeRequestSchema } from '../src/lib/employmentSchemas.js';
import { ChatRequestSchema } from '../src/lib/chatSchemas.js';
import { assembleSubscriptionAnalysis } from './analysisPipeline.js';
import { assembleEmploymentAnalysis } from './employmentPipeline.js';
import { assembleRentalAnalysis } from './rentalPipeline.js';
import { getServerConfig } from './config.js';
import {
  AnalysisServiceError,
  extractSubscriptionTermsWithGemini,
} from './geminiAnalyzer.js';
import { extractEmploymentTermsWithGemini } from './employmentAnalyzer.js';
import { extractRentalTermsWithGemini } from './rentalAnalyzer.js';
import { answerCrossQuestionWithGemini } from './chatAnalyzer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const config = getServerConfig();
const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Lightweight security headers suited for single-process Embarko deployment.
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=()'
  );
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob:",
      "font-src 'self' data: https://fonts.gstatic.com",
      "worker-src 'self' blob:",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
  next();
});

// Strict JSON body limit to stay lightweight inside 256 MB RAM.
app.use(express.json({ limit: config.maxJsonBody }));

// Handle malformed JSON payloads cleanly.
app.use(
  (
    err: unknown,
    _req: Request,
    res: Response,
    next: NextFunction
  ) => {
    if (
      err &&
      typeof err === 'object' &&
      ('status' in err || 'type' in err)
    ) {
      const typed = err as { status?: number; type?: string };
      if (typed.type === 'entity.too.large' || typed.status === 413) {
        res.status(413).json({
          error:
            'Document payload is too large for analysis. Please shorten or select only the subscription terms pages.',
          code: 'PAYLOAD_TOO_LARGE',
        });
        return;
      }
      if (typed.type === 'entity.parse.failed' || typed.status === 400) {
        res.status(400).json({
          error: 'Malformed JSON request body.',
          code: 'INVALID_JSON',
        });
        return;
      }
    }
    next(err);
  }
);

// Bounded in-memory sliding-window rate limiter for /api/analyze (no Redis/workers).
interface RateBucket {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateBucket>();

function isRateLimited(clientKey: string): boolean {
  const now = Date.now();
  const existing = rateBuckets.get(clientKey);
  if (!existing || existing.resetAt <= now) {
    if (rateBuckets.size >= config.rateLimitMaxBuckets) {
      for (const [k, v] of rateBuckets.entries()) {
        if (v.resetAt <= now) rateBuckets.delete(k);
      }
      if (rateBuckets.size >= config.rateLimitMaxBuckets) {
        const oldestKey = rateBuckets.keys().next().value;
        if (oldestKey) rateBuckets.delete(oldestKey);
      }
    }
    rateBuckets.set(clientKey, {
      count: 1,
      resetAt: now + config.rateLimitWindowMs,
    });
    return false;
  }

  existing.count += 1;
  return existing.count > config.rateLimitMaxRequests;
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'fineprint',
    aiConfigured: Boolean(config.geminiApiKey),
    modelConfigured: Boolean(config.geminiModel),
    uptimeSeconds: Math.round(process.uptime()),
  });
});

app.post('/api/analyze', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  const clientIp = req.ip || 'unknown';

  if (isRateLimited(clientIp)) {
    res.status(429).json({
      error: 'Too many analysis requests. Please wait a minute and try again.',
      code: 'RATE_LIMITED',
      demoAvailable: true,
    });
    return;
  }

  const parsed = MultiAnalyzeRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    const consentIssue = parsed.error.issues.some((issue) =>
      issue.path.includes('consentConfirmed')
    );
    res.status(400).json({
      error: consentIssue
        ? 'Explicit consent is required before sending document text to the AI provider.'
        : 'Invalid analysis request payload. Please verify your document text and try again.',
      code: consentIssue ? 'CONSENT_REQUIRED' : 'INVALID_REQUEST',
    });
    return;
  }

  const { documentType, pages, sourceType, fileName } = parsed.data;
  const totalChars = pages.reduce((acc, p) => acc + p.text.length, 0);
  const nonWsChars = pages.reduce(
    (acc, p) => acc + p.text.replace(/\s+/g, '').length,
    0
  );

  if (nonWsChars < 20) {
    res.status(400).json({
      error:
        'The submitted document does not contain enough readable text to analyse.',
      code: 'EMPTY_DOCUMENT',
    });
    return;
  }

  if (totalChars > config.maxTotalChars) {
    res.status(413).json({
      error: `Document text exceeds the ${config.maxTotalChars.toLocaleString()}-character server limit.`,
      code: 'DOCUMENT_TOO_LARGE',
    });
    return;
  }

  try {
    let result: unknown;
    if (documentType === 'employment') {
      const extraction = await extractEmploymentTermsWithGemini({
        apiKey: config.geminiApiKey,
        model: config.geminiModel,
        pages,
        sourceType,
      });
      result = assembleEmploymentAnalysis(extraction, pages, {
        sourceType,
        fileName: fileName ?? null,
      });
    } else if (documentType === 'rental') {
      const extraction = await extractRentalTermsWithGemini({
        apiKey: config.geminiApiKey,
        model: config.geminiModel,
        pages,
        sourceType,
      });
      result = assembleRentalAnalysis(extraction, pages, {
        sourceType,
        fileName: fileName ?? null,
      });
    } else {
      const extraction = await extractSubscriptionTermsWithGemini({
        apiKey: config.geminiApiKey,
        model: config.geminiModel,
        pages,
        sourceType,
      });
      result = assembleSubscriptionAnalysis(extraction, pages, {
        sourceType,
        fileName: fileName ?? null,
      });
    }

    // Log aggregate telemetry only — NEVER log document contents.
    console.info(
      `[fineprint] POST /api/analyze 200 type=${documentType} source=${sourceType} pages=${pages.length} chars=${totalChars} ms=${Date.now() - startedAt}`
    );

    res.json(result);
  } catch (err) {
    if (err instanceof AnalysisServiceError) {
      console.info(
        `[fineprint] POST /api/analyze ${err.statusCode} type=${documentType} code=${err.code} source=${sourceType} pages=${pages.length} chars=${totalChars} ms=${Date.now() - startedAt}`
      );
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        demoAvailable: err.demoAvailable,
      });
      return;
    }

    console.error(
      `[fineprint] POST /api/analyze 500 source=${sourceType} pages=${pages.length} chars=${totalChars} ms=${Date.now() - startedAt}`
    );
    res.status(500).json({
      error:
        'An unexpected error occurred while analysing the document. Please try again or use Demo Mode.',
      code: 'INTERNAL_ERROR',
      demoAvailable: true,
    });
  }
});

// Cross-questioning endpoint grounded strictly in the active document (no persistence).
app.post('/api/chat', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  const clientIp = req.ip || 'unknown';

  if (isRateLimited(clientIp)) {
    res.status(429).json({
      error: 'Too many requests. Please wait a minute and try again.',
      code: 'RATE_LIMITED',
    });
    return;
  }

  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Invalid chat request payload. Please enter a question and confirm document consent.',
      code: 'INVALID_REQUEST',
    });
    return;
  }

  try {
    const reply = await answerCrossQuestionWithGemini({
      apiKey: config.geminiApiKey,
      model: config.geminiModel,
      request: parsed.data,
    });
    console.info(
      `[fineprint] POST /api/chat 200 type=${parsed.data.documentType} source=${parsed.data.sourceType} ms=${Date.now() - startedAt}`
    );
    res.json(reply);
  } catch (err) {
    if (err instanceof AnalysisServiceError) {
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
        demoAvailable: err.demoAvailable,
      });
      return;
    }
    console.error(`[fineprint] POST /api/chat 500 ms=${Date.now() - startedAt}`);
    res.status(500).json({
      error: 'Unexpected error while answering your question.',
      code: 'INTERNAL_ERROR',
    });
  }
});

// Unknown API routes return JSON 404 rather than SPA HTML.
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({
    error: 'API endpoint not found.',
    code: 'NOT_FOUND',
  });
});

// Resolve Vite build directory relative to compiled server file (dist-server/server/index.js).
const candidateDistDirs = [
  path.resolve(__dirname, '../../dist'),
  path.resolve(process.cwd(), 'dist'),
];
const distDir =
  candidateDistDirs.find((dir) => fs.existsSync(path.join(dir, 'index.html'))) ??
  candidateDistDirs[0];

app.use(
  express.static(distDir, {
    maxAge: '1h',
    index: false,
  })
);

// SPA fallback compatible with Express 5 (avoids "*" path syntax error).
// Pass { root: distDir } so ancestor dot-directories (e.g. .gemini) are never rejected.
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    next();
    return;
  }
  const indexPath = path.join(distDir, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile('index.html', { root: distDir }, (err) => {
      if (err && !res.headersSent) {
        next(err);
      }
    });
    return;
  }
  res.status(503).send(
    'FinePrint frontend build not found. Run "npm run build" before starting the server.'
  );
});

const server = app.listen(config.port, config.host, () => {
  console.info(
    `[fineprint] Listening on http://${config.host}:${config.port} (aiConfigured=${Boolean(config.geminiApiKey)}, modelConfigured=${Boolean(config.geminiModel)})`
  );
});

function shutdown(signal: string): void {
  console.info(`[fineprint] Received ${signal}, shutting down cleanly.`);
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
