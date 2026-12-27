import { useCallback, useMemo, useRef, useState } from 'react';
import { ConsentModal } from '@/components/app-shell/ConsentModal';
import RentalUI from '@/components/fineprint-ui/RentalUI';
import { buildSampleComparisonRentalB } from '@/data/demoRental';
import { useDocumentAnalyzer } from '@/hooks/useDocumentAnalyzer';
import { DocumentValidationError } from '@/lib/textValidation';
import type { RentalAnalysis } from '@/types/rental';
import type { PendingDocumentReview } from '@/types/subscription';
import { ModuleExportModal } from './ModuleExportModal';
import { CrossQuestionChat } from './CrossQuestionChat';
import {
  DEFAULT_RENTAL_SIM_STATE,
  mapRentalToModuleProps,
  type RentalSimState,
} from './rentalModuleAdapter';

export function RentalView() {
  const analyzer = useDocumentAnalyzer('rental');
  const [sim, setSim] = useState<RentalSimState>(DEFAULT_RENTAL_SIM_STATE);
  const [compareDraft, setCompareDraft] = useState<RentalAnalysis | null>(null);
  const [compareReview, setCompareReview] = useState<PendingDocumentReview | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const pasteAreaRef = useRef<HTMLTextAreaElement>(null);

  const openPaste = useCallback(() => {
    setPasteOpen(true);
    requestAnimationFrame(() => {
      pasteAreaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      pasteAreaRef.current?.focus({ preventScroll: true });
    });
  }, []);

  const handleFieldChange = useCallback((id: string, value: string) => {
    setSim((prev) => ({ ...prev, [id]: value }));
  }, []);

  const handleCompareFile = useCallback(async (file: File) => {
    setCompareError(null);
    try {
      const { extractTextFromPdfFile } = await import('@/lib/pdfExtractor');
      const extracted = await extractTextFromPdfFile(file);
      setCompareReview({
        sourceType: 'pdf',
        fileName: file.name,
        pages: extracted.pages,
        pageCount: extracted.pageCount,
        characterCount: extracted.characterCount,
        warnings: extracted.warnings,
      });
    } catch (err) {
      setCompareError(
        err instanceof DocumentValidationError
          ? err.message
          : 'Could not extract text from the comparison PDF.'
      );
    }
  }, []);

  const confirmCompareAnalyze = useCallback(async () => {
    if (!compareReview) return;
    const snap = compareReview;
    setCompareReview(null);
    setCompareError(null);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentType: 'rental',
          sourceType: snap.sourceType,
          fileName: snap.fileName,
          pages: snap.pages,
          consentConfirmed: true,
        }),
      });
      const payload = (await res.json().catch(() => null)) as
        | (RentalAnalysis & { documentType?: string })
        | { error?: string }
        | null;
      if (!res.ok) {
        setCompareError(
          payload && 'error' in payload && typeof payload.error === 'string'
            ? payload.error
            : 'Could not analyse the second agreement version.'
        );
        return;
      }
      if (!payload || !('documentType' in payload) || payload.documentType !== 'rental') {
        setCompareError('Unexpected response format for comparison draft.');
        return;
      }
      setCompareDraft(payload as RentalAnalysis);
    } catch {
      setCompareError('Could not reach the FinePrint analysis server.');
    }
  }, [compareReview]);

  const mapped = useMemo(
    () => mapRentalToModuleProps(analyzer.analysis, compareDraft, sim),
    [analyzer.analysis, compareDraft, sim]
  );

  return (
    <div className="fpm-view">
      <RentalUI
        stage={analyzer.stage}
        error={analyzer.error}
        sections={mapped.sections}
        findings={mapped.findings}
        fields={mapped.fields}
        results={mapped.results}
        comparison={mapped.comparison}
        onFieldChange={handleFieldChange}
        onAnalyzeFile={analyzer.onAnalyzeFile}
        onCompareFile={(file) => void handleCompareFile(file)}
        onPasteRequest={openPaste}
        onLoadDemo={analyzer.onLoadDemo}
        onReset={() => {
          setCompareDraft(null);
          setCompareError(null);
          setPasteOpen(false);
          analyzer.onReset();
        }}
        onExport={analyzer.onExport}
      />

      {analyzer.stage === 'idle' && (
        <div className="fpm-companion" aria-label="Additional input options">
          <button
            type="button"
            className="fpm-companion-btn"
            onClick={analyzer.onLoadDemo}
          >
            Try sample rental agreement (Maple Residency — ₹15k rent / ₹45k deposit)
          </button>
          <details
            className="fpm-companion-details"
            open={pasteOpen}
            onToggle={(e) => setPasteOpen(e.currentTarget.open)}
          >
            <summary>Or paste rental agreement text manually</summary>
            <textarea
              ref={pasteAreaRef}
              rows={6}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Paste the full rental/lease agreement here..."
            />
            <button
              type="button"
              className="fpm-companion-btn"
              disabled={!pasteText.trim()}
              onClick={() => analyzer.onAnalyzeText(pasteText.trim())}
            >
              Analyse pasted rental terms
            </button>
          </details>
        </div>
      )}

      {analyzer.stage === 'complete' && analyzer.analysis && (
        <div className="fpm-companion fpm-no-print" aria-label="Comparison shortcuts">
          <button
            type="button"
            className="fpm-companion-btn"
            onClick={() => setCompareDraft(buildSampleComparisonRentalB())}
          >
            Load sample revised Draft B (₹16k rent / ₹60k deposit / 9m lock-in)
          </button>
          {compareDraft && (
            <button
              type="button"
              className="fpm-companion-btn fpm-companion-plain"
              onClick={() => setCompareDraft(null)}
            >
              Clear Draft B comparison
            </button>
          )}
          {compareError && <p role="alert">{compareError}</p>}
        </div>
      )}

      {analyzer.pendingReview && (
        <ConsentModal
          review={analyzer.pendingReview}
          aiConfigured={
            analyzer.healthStatus.aiConfigured &&
            analyzer.healthStatus.modelConfigured
          }
          healthChecked={analyzer.healthStatus.checked}
          onConfirm={() => void analyzer.confirmAndAnalyze()}
          onCancel={analyzer.cancelPendingReview}
          onLoadDemo={() => {
            analyzer.cancelPendingReview();
            analyzer.onLoadDemo();
          }}
        />
      )}

      {compareReview && (
        <ConsentModal
          review={compareReview}
          aiConfigured={
            analyzer.healthStatus.aiConfigured &&
            analyzer.healthStatus.modelConfigured
          }
          healthChecked={analyzer.healthStatus.checked}
          onConfirm={() => void confirmCompareAnalyze()}
          onCancel={() => setCompareReview(null)}
          onLoadDemo={() => {
            setCompareReview(null);
            setCompareDraft(buildSampleComparisonRentalB());
          }}
        />
      )}

      {analyzer.isExportOpen && analyzer.analysis && (
        <ModuleExportModal
          analysis={analyzer.analysis}
          onClose={analyzer.closeExport}
        />
      )}

      <CrossQuestionChat
        documentType="rental"
        sourceType={analyzer.activeSourceType}
        pages={analyzer.activePages}
        analysisSummary={
          analyzer.analysis
            ? [
                analyzer.analysis.propertyLabel,
                analyzer.analysis.tenancy.lockInSummary,
                analyzer.analysis.tenancy.noticeSummary,
                analyzer.analysis.deposit.refundDeadlineSummary,
              ]
                .filter(Boolean)
                .join(' | ')
            : undefined
        }
      />
    </div>
  );
}
