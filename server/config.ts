import fs from 'node:fs';
import path from 'node:path';

/**
 * Lightweight zero-dependency .env loader for local development.
 * Never overrides environment variables already injected by the host (e.g., Embarko).
 */
function loadLocalEnvFile(): void {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex <= 0) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!(key in process.env)) {
        process.env[key] = value;
      }
    }
  } catch {
    // Do not crash if a local .env file cannot be read.
  }
}

loadLocalEnvFile();

export interface ServerConfig {
  port: number;
  host: string;
  geminiApiKey: string;
  geminiModel: string;
  maxJsonBody: string;
  maxTotalChars: number;
  maxPages: number;
  rateLimitWindowMs: number;
  rateLimitMaxRequests: number;
  rateLimitMaxBuckets: number;
}

function parsePort(raw: string | undefined): number {
  const parsed = Number.parseInt(raw ?? '3000', 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    return 3000;
  }
  return parsed;
}

export function getServerConfig(): ServerConfig {
  return {
    port: parsePort(process.env.PORT),
    host: '0.0.0.0',
    geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
    geminiModel: (process.env.GEMINI_MODEL ?? '').trim(),
    maxJsonBody: '512kb',
    maxTotalChars: 150_000,
    maxPages: 50,
    rateLimitWindowMs: 60_000,
    rateLimitMaxRequests: 15,
    rateLimitMaxBuckets: 500,
  };
}
