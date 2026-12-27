import { useCallback, useEffect, useRef, useState } from 'react';
import { buildDemoEmploymentAnalysis, DEMO_EMPLOYMENT_PAGES } from '@/data/demoEmployment';
import { buildDemoRentalAnalysis, DEMO_RENTAL_PAGES } from '@/data/demoRental';
import {
  DocumentValidationError,
  validatePastedText,
} from '@/lib/textValidation';
import type { DocumentCategory } from '@/types/documents';
import type { EmploymentAnalysis } from '@/types/employment';
import type { RentalAnalysis } from '@/types/rental';
import type { AnalyzerStage, DocumentPage, PendingDocumentReview } from '@/types/subscription';
import type { ServerHealthStatus } from './useSubscriptionAnalyzer';

export type ModuleAnalysis<T extends 'employment' | 'rental'> =
  T extends 'employment' ? EmploymentAnalysis : RentalAnalysis;

export function useDocumentAnalyzer<T extends 'employment' | 'rental'>(
  documentType: T
) {
  const [stage, setStage] = useState<AnalyzerStage>('idle');
  const [analysis, setAnalysis] = useState<ModuleAnalysis<T> | null>(null);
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

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then(async (res) => {
        if (!res.ok) throw new Error('health failed');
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
      abortRef.current?.abort();
    };
  }, []);

  const abortInFlight = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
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
        setStage('error');
        setError(
          err instanceof DocumentValidationError
            ? err.message
            : 'Could not validate the pasted document text.'
        );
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
        const { extractTextFromPdfFile } = await import('@/lib/pdfExtractor');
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
        setStage('error');
        setError(
          err instanceof DocumentValidationError
            ? err.message
            : 'Could not extract text from the selected PDF.'
        );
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
    const snap = pendingReview;
    setPendingReview(null);
    setError(null);
    setAnalysis(null);
    setStage('analyzing');

    abortInFlight();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentType: documentType as DocumentCategory,
          sourceType: snap.sourceType,
          fileName: snap.fileName,
          pages: snap.pages,
          consentConfirmed: true,
        }),
        signal: controller.signal,
      });

      const payload = (await response.json().catch(() => null)) as
        | (ModuleAnalysis<T> & { documentType?: string })
        | { error?: string }
        | null;

      if (!response.ok) {
        const msg =
          payload && 'error' in payload && typeof payload.error === 'string'
            ? payload.error
            : 'Unable to complete live analysis right now. Try Sample Demo Mode.';
        setStage('error');
        setError(msg);
        return;
      }

      if (!payload || !('documentType' in payload) || payload.documentType !== documentType) {
        setStage('error');
        setError('Server returned an unexpected analysis format.');
        return;
      }

      setAnalysis(payload as ModuleAnalysis<T>);
      setActivePages(snap.pages);
      setActiveSourceType(snap.sourceType);
      setStage('complete');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setStage('error');
      setError('Could not reach the FinePrint analysis server.');
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }, [abortInFlight, documentType, pendingReview]);

  const onLoadDemo = useCallback(() => {
    abortInFlight();
    setPendingReview(null);
    setError(null);
    const fixture =
      documentType === 'employment'
        ? buildDemoEmploymentAnalysis()
        : buildDemoRentalAnalysis();
    setAnalysis(fixture as ModuleAnalysis<T>);
    setActivePages(
      documentType === 'employment' ? DEMO_EMPLOYMENT_PAGES : DEMO_RENTAL_PAGES
    );
    setActiveSourceType('demo');
    setStage('complete');
  }, [abortInFlight, documentType]);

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
    if (analysis) setIsExportOpen(true);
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
