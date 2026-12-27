import { useCallback, useEffect, useRef, useState } from 'react';
import { buildDemoAnalysis, DEMO_DOCUMENT_PAGES } from '../data/demoAnalysis';
import {
  DocumentValidationError,
  validatePastedText,
} from '../lib/textValidation';
import { SubscriptionAnalysisSchema } from '../lib/schemas';
import type {
  AnalyzerStage,
  DocumentPage,
  PendingDocumentReview,
  SubscriptionAnalysis,
} from '../types/subscription';

export interface ServerHealthStatus {
  checked: boolean;
  reachable: boolean;
  aiConfigured: boolean;
  modelConfigured: boolean;
}

export interface UseSubscriptionAnalyzerResult {
  // Core FinePrintUIProps contract
  stage: AnalyzerStage;
  analysis: SubscriptionAnalysis | null;
  error: string | null;
  onAnalyzeText: (text: string) => void;
  onAnalyzeFile: (file: File) => void;
  onLoadDemo: () => void;
  onReset: () => void;
  onExport: () => void;

  // App-shell controls (consent review, export modal, server readiness)
  pendingReview: PendingDocumentReview | null;
  activePages: DocumentPage[];
  activeSourceType: 'text' | 'pdf' | 'demo';
  isExportOpen: boolean;
  healthStatus: ServerHealthStatus;
  confirmAndAnalyze: () => Promise<void>;
  cancelPendingReview: () => void;
  closeExport: () => void;
}

export function useSubscriptionAnalyzer(): UseSubscriptionAnalyzerResult {
  const [stage, setStage] = useState<AnalyzerStage>('idle');
  const [analysis, setAnalysis] = useState<SubscriptionAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pendingReview, setPendingReview] =
    useState<PendingDocumentReview | null>(null);
  const [activePages, setActivePages] = useState<DocumentPage[]>([]);
  const [activeSourceType, setActiveSourceType] = useState<'text' | 'pdf' | 'demo'>('demo');
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [healthStatus, setHealthStatus] = useState<ServerHealthStatus>({
    checked: false,
    reachable: false,
    aiConfigured: false,
    modelConfigured: false,
  });

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then(async (res) => {
        if (!res.ok) throw new Error('health check failed');
        const data = (await res.json()) as {
          aiConfigured?: boolean;
          modelConfigured?: boolean;
        };
        if (!active) return;
        setHealthStatus({
          checked: true,
          reachable: true,
          aiConfigured: Boolean(data.aiConfigured),
          modelConfigured: Boolean(data.modelConfigured),
        });
      })
      .catch(() => {
        if (!active) return;
        setHealthStatus({
          checked: true,
          reachable: false,
          aiConfigured: false,
          modelConfigured: false,
        });
      });

    return () => {
      active = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  const abortInFlight = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const onAnalyzeText = useCallback(
    (text: string) => {
      abortInFlight();
      setError(null);
      try {
        const validated = validatePastedText(text);
        setPendingReview({
          sourceType: 'text',
          fileName: null,
          pages: validated.pages,
          pageCount: null,
          characterCount: validated.characterCount,
          warnings: validated.warnings,
        });
      } catch (err) {
        const message =
          err instanceof DocumentValidationError
            ? err.message
            : 'Could not validate the pasted subscription terms.';
        setStage('error');
        setError(message);
      }
    },
    [abortInFlight]
  );

  const onAnalyzeFile = useCallback(
    async (file: File) => {
      abortInFlight();
      setError(null);
      setAnalysis(null);
      setStage('extracting');

      try {
        const { extractTextFromPdfFile } = await import('../lib/pdfExtractor');
        const extracted = await extractTextFromPdfFile(file);
        setStage('idle');
        setPendingReview({
          sourceType: 'pdf',
          fileName: file.name,
          pages: extracted.pages,
          pageCount: extracted.pageCount,
          characterCount: extracted.characterCount,
          warnings: extracted.warnings,
        });
      } catch (err) {
        const message =
          err instanceof DocumentValidationError
            ? err.message
            : 'Could not extract text from the selected PDF file.';
        setStage('error');
        setError(message);
      }
    },
    [abortInFlight]
  );

  const cancelPendingReview = useCallback(() => {
    setPendingReview(null);
    setStage((prev) => (prev === 'extracting' ? 'idle' : prev));
  }, []);

  const confirmAndAnalyze = useCallback(async () => {
    if (!pendingReview) return;
    const reviewSnapshot = pendingReview;
    setPendingReview(null);
    setError(null);
    setAnalysis(null);
    setStage('analyzing');

    abortInFlight();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceType: reviewSnapshot.sourceType,
          fileName: reviewSnapshot.fileName,
          pages: reviewSnapshot.pages,
          consentConfirmed: true,
        }),
        signal: controller.signal,
      });

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok) {
        const serverError =
          payload &&
          typeof payload === 'object' &&
          'error' in payload &&
          typeof (payload as { error?: unknown }).error === 'string'
            ? (payload as { error: string }).error
            : 'Unable to complete live analysis right now. Please try again or use Demo Mode.';
        setStage('error');
        setError(serverError);
        return;
      }

      const validated = SubscriptionAnalysisSchema.safeParse(payload);
      if (!validated.success) {
        setStage('error');
        setError(
          'Received an unexpected analysis format from the server. Please try again or explore Demo Mode.'
        );
        return;
      }

      setAnalysis(payload as SubscriptionAnalysis);
      setActivePages(reviewSnapshot.pages);
      setActiveSourceType(reviewSnapshot.sourceType);
      setStage('complete');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setStage('error');
      setError(
        'Could not reach the FinePrint analysis server. Check that the server is running or explore Demo Mode offline.'
      );
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, [abortInFlight, pendingReview]);

  const onLoadDemo = useCallback(() => {
    abortInFlight();
    setPendingReview(null);
    setError(null);
    const demo = buildDemoAnalysis();
    setAnalysis(demo);
    setActivePages(DEMO_DOCUMENT_PAGES);
    setActiveSourceType('demo');
    setStage('complete');
  }, [abortInFlight]);

  const onReset = useCallback(() => {
    abortInFlight();
    setPendingReview(null);
    setIsExportOpen(false);
    setError(null);
    setAnalysis(null);
    setActivePages([]);
    setStage('idle');
  }, [abortInFlight]);

  const onExport = useCallback(() => {
    if (!analysis) return;
    setIsExportOpen(true);
  }, [analysis]);

  const closeExport = useCallback(() => {
    setIsExportOpen(false);
  }, []);

  return {
    stage,
    analysis,
    error,
    onAnalyzeText,
    onAnalyzeFile,
    onLoadDemo,
    onReset,
    onExport,
    pendingReview,
    activePages,
    activeSourceType,
    isExportOpen,
    healthStatus,
    confirmAndAnalyze,
    cancelPendingReview,
    closeExport,
  };
}
