import { useCallback, useMemo, useRef, useState } from 'react';
import { ConsentModal } from '@/components/app-shell/ConsentModal';
import EmploymentUI from '@/components/fineprint-ui/EmploymentUI';
import { buildSampleComparisonOfferB } from '@/data/demoEmployment';
import { useDocumentAnalyzer } from '@/hooks/useDocumentAnalyzer';
import { DocumentValidationError } from '@/lib/textValidation';
import type { EmploymentAnalysis } from '@/types/employment';
import type { PendingDocumentReview } from '@/types/subscription';
import { ModuleExportModal } from './ModuleExportModal';
import { CrossQuestionChat } from './CrossQuestionChat';
import {
  DEFAULT_EMPLOYMENT_SIM_STATE,
  mapEmploymentToModuleProps,
  type EmploymentSimState,
} from './employmentModuleAdapter';

export function EmploymentView() {
  const analyzer = useDocumentAnalyzer('employment');
  const [sim, setSim] = useState<EmploymentSimState>(DEFAULT_EMPLOYMENT_SIM_STATE);
  const [compareOffer, setCompareOffer] = useState<EmploymentAnalysis | null>(null);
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
          documentType: 'employment',
          sourceType: snap.sourceType,
          fileName: snap.fileName,
          pages: snap.pages,
          consentConfirmed: true,
        }),
      });
      const payload = (await res.json().catch(() => null)) as
        | (EmploymentAnalysis & { documentType?: string })
        | { error?: string }
        | null;
      if (!res.ok) {
        setCompareError(
          payload && 'error' in payload && typeof payload.error === 'string'
            ? payload.error
            : 'Could not analyse the second offer.'
        );
        return;
      }
      if (!payload || !('documentType' in payload) || payload.documentType !== 'employment') {
        setCompareError('Unexpected response format for Offer B.');
        return;
      }
      setCompareOffer(payload as EmploymentAnalysis);
    } catch {
      setCompareError('Could not reach the FinePrint analysis server.');
    }
  }, [compareReview]);

  const mapped = useMemo(
    () => mapEmploymentToModuleProps(analyzer.analysis, compareOffer, sim),
    [analyzer.analysis, compareOffer, sim]
  );

  return (
    <div className="fpm-view">
      <EmploymentUI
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
          setCompareOffer(null);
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
            Try sample job offer (Northstar Labs — ₹8L CTC / ₹6L fixed)
          </button>
          <details
            className="fpm-companion-details"
            open={pasteOpen}
            onToggle={(e) => setPasteOpen(e.currentTarget.open)}
          >
            <summary>Or paste offer letter text manually</summary>
            <textarea
              ref={pasteAreaRef}
              rows={6}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder="Paste the full employment offer letter here..."
            />
            <button
              type="button"
              className="fpm-companion-btn"
              disabled={!pasteText.trim()}
              onClick={() => analyzer.onAnalyzeText(pasteText.trim())}
            >
              Analyse pasted offer terms
            </button>
          </details>
        </div>
      )}

      {analyzer.stage === 'complete' && analyzer.analysis && (
        <div className="fpm-companion fpm-no-print" aria-label="Comparison shortcuts">
          <button
            type="button"
            className="fpm-companion-btn"
            onClick={() => setCompareOffer(buildSampleComparisonOfferB())}
          >
            Load sample Offer B (₹7.8L CTC / ₹6.6L fixed)
          </button>
          {compareOffer && (
            <button
              type="button"
              className="fpm-companion-btn fpm-companion-plain"
              onClick={() => setCompareOffer(null)}
            >
              Clear Offer B comparison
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
            setCompareOffer(buildSampleComparisonOfferB());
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
        documentType="employment"
        sourceType={analyzer.activeSourceType}
        pages={analyzer.activePages}
        analysisSummary={
          analyzer.analysis
            ? [
                analyzer.analysis.companyName,
                analyzer.analysis.roleTitle,
                analyzer.analysis.obligations.noticeSummary,
                analyzer.analysis.obligations.joiningBonusRepaymentSummary,
              ]
                .filter(Boolean)
                .join(' | ')
            : undefined
        }
      />
    </div>
  );
}
