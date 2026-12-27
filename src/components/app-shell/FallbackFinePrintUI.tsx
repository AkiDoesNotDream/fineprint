import { useRef, useState, type DragEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSearch,
  FileUp,
  HelpCircle,
  Info,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { getDemoAgreementPlainText } from '../../data/demoAnalysis';
import {
  formatIntervalLabel,
  formatMinorCurrency,
} from '../../lib/formatters';
import type {
  Finding,
  FinePrintUIProps,
  Severity,
} from '../../types/subscription';
import './fallback-ui.css';

const SEVERITY_ORDER: Severity[] = ['high', 'medium', 'low', 'info'];

function severityRank(severity: Severity): number {
  return SEVERITY_ORDER.indexOf(severity);
}

/**
 * Default Parchi-themed FinePrint UI located OUTSIDE src/components/fineprint-ui/.
 * Strictly uses Warm Cream (#F4EAD2) and Espresso Brown (#3C1B07) plus opacity variations.
 * Automatically yields to Claude's src/components/fineprint-ui/FinePrintUI.tsx when present.
 */
export function FallbackFinePrintUI({
  stage,
  analysis,
  error,
  onAnalyzeText,
  onAnalyzeFile,
  onLoadDemo,
  onReset,
  onExport,
}: FinePrintUIProps) {
  const [inputMode, setInputMode] = useState<'paste' | 'upload'>('paste');
  const [pastedText, setPastedText] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [selectedMonths, setSelectedMonths] = useState<1 | 3 | 6 | 12>(12);
  const [severityFilter, setSeverityFilter] = useState<'all' | Severity>('all');
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [showUnverified, setShowUnverified] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isBusy = stage === 'extracting' || stage === 'analyzing';

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAnalyzeText(pastedText);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onAnalyzeFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onAnalyzeFile(file);
    }
  };

  const toggleChecklistItem = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleFillSampleText = () => {
    setInputMode('paste');
    setPastedText(getDemoAgreementPlainText());
  };

  const renderLandingAndInput = () => (
    <div className="fp-shell">
      <header className="fp-topbar">
        <div className="fp-brand-lockup">
          <span className="fp-brand-mark" aria-hidden="true">
            FP
          </span>
          <div>
            <div className="fp-brand-name">FinePrint</div>
            <div className="fp-brand-tag">Understand before you commit.</div>
          </div>
        </div>
        <button
          type="button"
          className="fp-btn fp-btn-secondary"
          onClick={onLoadDemo}
        >
          <Sparkles size={15} aria-hidden="true" />
          Try Sample Demo
        </button>
      </header>

      <main className="fp-landing-main">
        <section className="fp-hero">
          <div className="fp-eyebrow">Subscription Decision Intelligence · Release 1</div>
          <h1 className="fp-hero-title">
            Read the commitment before you click subscribe.
          </h1>
          <p className="fp-hero-lead">
            FinePrint inspects subscription terms for free trials, automatic
            renewals, hidden fees, cancellation traps, and refund limits. It
            computes deterministic 1, 3, 6, and 12-month exposure and links
            every key finding to its exact source quote.
          </p>

          <div className="fp-pill-row" aria-label="What FinePrint is">
            <span className="fp-pill">Source-linked evidence</span>
            <span className="fp-pill">Minor-unit cost math</span>
            <span className="fp-pill">Actionable cancellation checklist</span>
            <span className="fp-pill">No permanent document storage</span>
          </div>
        </section>

        <section className="fp-input-panel" aria-label="Analyse subscription terms">
          <div className="fp-tabs" role="tablist" aria-label="Input method">
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'paste'}
              className={`fp-tab ${inputMode === 'paste' ? 'is-active' : ''}`}
              onClick={() => setInputMode('paste')}
            >
              Paste terms text
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inputMode === 'upload'}
              className={`fp-tab ${inputMode === 'upload' ? 'is-active' : ''}`}
              onClick={() => setInputMode('upload')}
            >
              Upload text-based PDF
            </button>
          </div>

          {stage === 'error' && error && (
            <div className="fp-callout fp-callout-strong" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <div className="fp-error-body">
                <strong>Could not complete this step</strong>
                <p>{error}</p>
                <div className="fp-error-actions">
                  <button
                    type="button"
                    className="fp-btn fp-btn-primary fp-btn-sm"
                    onClick={onLoadDemo}
                  >
                    Open Sample Demo (no API key needed)
                  </button>
                  <button
                    type="button"
                    className="fp-btn fp-btn-secondary fp-btn-sm"
                    onClick={onReset}
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            </div>
          )}

          {inputMode === 'paste' ? (
            <form onSubmit={handlePasteSubmit} className="fp-paste-form">
              <label htmlFor="fp-terms-textarea" className="fp-label">
                Subscription terms, pricing page copy, or checkout policy
              </label>
              <textarea
                id="fp-terms-textarea"
                className="fp-textarea"
                rows={9}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder="Paste free trial conditions, billing frequency, renewal clauses, cancellation deadlines, and refund rules here..."
              />
              <div className="fp-form-footer">
                <div className="fp-helper-links">
                  <span>{pastedText.length.toLocaleString()} chars</span>
                  <button
                    type="button"
                    className="fp-inline-link"
                    onClick={handleFillSampleText}
                  >
                    Insert fictional sample text
                  </button>
                </div>
                <div className="fp-btn-group">
                  <button
                    type="button"
                    className="fp-btn fp-btn-secondary"
                    onClick={onLoadDemo}
                  >
                    Load Demo Analysis
                  </button>
                  <button
                    type="submit"
                    className="fp-btn fp-btn-primary"
                    disabled={isBusy}
                  >
                    <FileSearch size={16} aria-hidden="true" />
                    Review &amp; Analyse
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="fp-upload-wrap">
              <div
                className={`fp-dropzone ${isDragging ? 'is-dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
              >
                <FileUp size={30} aria-hidden="true" />
                <h3>Drop a text-based PDF here</h3>
                <p>
                  Extracted page-by-page inside your browser using PDF.js before
                  anything is sent. Up to 10 MB and 50 pages. Scanned image-only
                  PDFs are detected and rejected (no OCR in v1).
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="fp-hidden-input"
                  onChange={handleFileChange}
                />
                <div className="fp-btn-group">
                  <button
                    type="button"
                    className="fp-btn fp-btn-primary"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isBusy}
                  >
                    Choose PDF file
                  </button>
                  <button
                    type="button"
                    className="fp-btn fp-btn-secondary"
                    onClick={onLoadDemo}
                  >
                    Load Demo Analysis
                  </button>
                </div>
              </div>
            </div>
          )}

          <p className="fp-consent-footnote">
            <ShieldCheck size={14} aria-hidden="true" />
            You will always review extracted text and explicitly consent before
            anything is sent to the Google Gemini API.
          </p>
        </section>

        <section className="fp-pillars" aria-label="How FinePrint works">
          <article className="fp-pillar">
            <span className="fp-pillar-num">01</span>
            <h2>Not a tracker. Not a chatbot.</h2>
            <p>
              Built specifically to evaluate subscription agreements before you
              agree—separating explicit clauses, calculated totals, assumptions,
              and missing details.
            </p>
          </article>
          <article className="fp-pillar">
            <span className="fp-pillar-num">02</span>
            <h2>Verified verbatim quotes</h2>
            <p>
              Every finding must match an exact quotation in your document.
              Hallucinated quotes or invented page numbers are quarantined and
              never presented as verified facts.
            </p>
          </article>
          <article className="fp-pillar">
            <span className="fp-pillar-num">03</span>
            <h2>Deterministic cost math</h2>
            <p>
              All 1, 3, 6, and 12-month projections use integer minor currency
              units (such as paise for INR) inside TypeScript—never LLM
              arithmetic.
            </p>
          </article>
        </section>
      </main>

      <footer className="fp-footer">
        <span>FinePrint · Understand before you commit.</span>
        <span>
          Subscription Intelligence v1 · Built to extend to employment &amp;
          rental agreements next.
        </span>
      </footer>
    </div>
  );

  const renderLoading = () => (
    <div className="fp-shell">
      <header className="fp-topbar">
        <div className="fp-brand-lockup">
          <span className="fp-brand-mark" aria-hidden="true">
            FP
          </span>
          <div>
            <div className="fp-brand-name">FinePrint</div>
            <div className="fp-brand-tag">Understand before you commit.</div>
          </div>
        </div>
        <button
          type="button"
          className="fp-btn fp-btn-secondary"
          onClick={onReset}
        >
          Cancel
        </button>
      </header>
      <main className="fp-loading-state" aria-live="polite">
        <div className="fp-spinner" aria-hidden="true" />
        <div className="fp-eyebrow">
          {stage === 'extracting' ? 'Step 1 of 2 · Local Browser Extraction' : 'Step 2 of 2 · Decision Intelligence'}
        </div>
        <h1>
          {stage === 'extracting'
            ? 'Reading PDF pages in your browser…'
            : 'Extracting clauses & verifying quotes…'}
        </h1>
        <p>
          {stage === 'extracting'
            ? 'Separating text page-by-page and checking for scanned or unreadable content. Nothing leaves your browser yet.'
            : 'Extracting subscription terms, matching verbatim quotations against your source text, and calculating minor-unit cost projections.'}
        </p>
      </main>
    </div>
  );

  const renderReport = () => {
    if (!analysis) return renderLandingAndInput();

    const isDemo = analysis.analysisSource === 'demo';
    const activeProjection =
      analysis.projections.find((p) => p.months === selectedMonths) ??
      analysis.projections[analysis.projections.length - 1];

    const filteredFindings: Finding[] = [...analysis.findings]
      .filter((f) => severityFilter === 'all' || f.severity === severityFilter)
      .sort((a, b) => severityRank(a.severity) - severityRank(b.severity));

    const checklist = analysis.cancellation?.checklist ?? [];
    const completedCount = checklist.filter((c) => checkedIds[c.id]).length;

    const title =
      [analysis.providerName, analysis.planName].filter(Boolean).join(' — ') ||
      'Subscription Terms Analysis';

    return (
      <div className="fp-shell">
        <header className="fp-topbar fp-no-print">
          <div className="fp-brand-lockup">
            <button
              type="button"
              className="fp-btn fp-btn-secondary fp-btn-sm"
              onClick={onReset}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              New Analysis
            </button>
            <div className="fp-brand-inline">
              <strong>FinePrint</strong> · Understand before you commit.
            </div>
          </div>
          <div className="fp-btn-group">
            <button
              type="button"
              className="fp-btn fp-btn-secondary"
              onClick={onReset}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Reset
            </button>
            <button
              type="button"
              className="fp-btn fp-btn-primary"
              onClick={onExport}
            >
              <Download size={15} aria-hidden="true" />
              Export Report
            </button>
          </div>
        </header>

        <main className="fp-report-main">
          {isDemo && (
            <div className="fp-demo-banner" role="note">
              <Sparkles size={16} aria-hidden="true" />
              <div>
                <strong>SAMPLE ANALYSIS (DEMO MODE):</strong> This report was
                generated offline from a fictional subscription agreement with
                no Gemini API key. It did not come from a live upload.
              </div>
            </div>
          )}

          {/* 1. Summary Header */}
          <section className="fp-report-hero">
            <div className="fp-eyebrow">
              {isDemo ? 'Sample Subscription Brief' : 'Verified Subscription Brief'}
              {analysis.meta?.pageCount
                ? ` · ${analysis.meta.pageCount} page${analysis.meta.pageCount > 1 ? 's' : ''}`
                : ''}
            </div>
            <h1 className="fp-report-title">{title}</h1>
            <p className="fp-report-source">
              Source: {analysis.meta?.fileName ?? 'Provided subscription terms'}
              {analysis.verificationSummary && (
                <>
                  {' '}
                  · {analysis.verificationSummary.verifiedQuotes} of{' '}
                  {analysis.verificationSummary.totalQuotesChecked} quote
                  {analysis.verificationSummary.totalQuotesChecked === 1 ? '' : 's'}{' '}
                  verified verbatim
                </>
              )}
            </p>

            <div className="fp-kpi-grid">
              <div className="fp-kpi-card">
                <span className="fp-kpi-label">Recurring Price</span>
                <strong className="fp-kpi-value">
                  {analysis.recurringPrice
                    ? `${formatMinorCurrency(analysis.recurringPrice.amountMinor, analysis.recurringPrice.currency, { trimZeroFraction: true })}`
                    : 'Not specified'}
                </strong>
                <span className="fp-kpi-sub">
                  {analysis.recurringPrice
                    ? `per ${formatIntervalLabel(analysis.recurringPrice.interval)}`
                    : 'No recurring rate found'}
                </span>
              </div>

              <div className="fp-kpi-card">
                <span className="fp-kpi-label">Free / Paid Trial</span>
                <strong className="fp-kpi-value">
                  {analysis.trial
                    ? `${analysis.trial.durationDays ?? '?'} days`
                    : 'None stated'}
                </strong>
                <span className="fp-kpi-sub">
                  {analysis.trial
                    ? formatMinorCurrency(
                        analysis.trial.priceMinor ?? 0,
                        analysis.currency,
                        { trimZeroFraction: true }
                      )
                    : 'Billing may start immediately'}
                </span>
              </div>

              <div className="fp-kpi-card">
                <span className="fp-kpi-label">Automatic Renewal</span>
                <strong className="fp-kpi-value">
                  {analysis.autoRenewal === true
                    ? 'Enabled'
                    : analysis.autoRenewal === false
                      ? 'Disabled'
                      : 'Not specified'}
                </strong>
                <span className="fp-kpi-sub">
                  {analysis.autoRenewal === true
                    ? 'Continues until you cancel'
                    : analysis.autoRenewal === false
                      ? 'Manual renewal only'
                      : 'Verify before committing'}
                </span>
              </div>

              <div className="fp-kpi-card fp-kpi-card-ink">
                <span className="fp-kpi-label">12-Month Commitment</span>
                <strong className="fp-kpi-value">
                  {(() => {
                    const y = analysis.projections.find((p) => p.months === 12);
                    return y && y.totalMinor !== null
                      ? formatMinorCurrency(y.totalMinor, y.currency, {
                          trimZeroFraction: true,
                        })
                      : 'Cannot calculate';
                  })()}
                </strong>
                <span className="fp-kpi-sub">
                  Deterministic · minor-unit math
                </span>
              </div>
            </div>
          </section>

          {/* 2. Key Terms: Trial, First Charge, Intro, One-time, Minimum Commitment */}
          <section className="fp-section">
            <div className="fp-section-head">
              <h2>
                <Info size={18} aria-hidden="true" />
                Core Commitment Terms
              </h2>
              <span className="fp-basis-tag">Explicitly stated</span>
            </div>

            <div className="fp-detail-grid">
              <div className="fp-detail-box">
                <h3>First Charge Timing</h3>
                <p>
                  {analysis.firstChargeSummary ??
                    'Not specified in the provided terms.'}
                </p>
              </div>
              <div className="fp-detail-box">
                <h3>Cancellation Terms</h3>
                <p>
                  {analysis.cancellationSummary ??
                    'Not specified in the provided terms.'}
                </p>
              </div>
              <div className="fp-detail-box">
                <h3>Refund Policy</h3>
                <p>
                  {analysis.refundSummary ??
                    'Not specified in the provided terms.'}
                </p>
              </div>
              <div className="fp-detail-box">
                <h3>Introductory &amp; Additional Fees</h3>
                <p>
                  {analysis.introductoryPrice
                    ? `Intro: ${formatMinorCurrency(analysis.introductoryPrice.amountMinor, analysis.introductoryPrice.currency)} / ${formatIntervalLabel(analysis.introductoryPrice.interval)}. `
                    : 'No introductory pricing stated. '}
                  {analysis.oneTimeFees.length > 0
                    ? `One-time fees: ${analysis.oneTimeFees.map((f) => `${f.label} (${formatMinorCurrency(f.amountMinor, f.currency)})`).join(', ')}.`
                    : 'No one-time fees itemized.'}
                </p>
              </div>
            </div>

            {analysis.minimumCommitment && (
              <div className="fp-callout" style={{ marginTop: '12px' }}>
                <AlertTriangle size={16} aria-hidden="true" />
                <div>
                  <strong>Minimum Commitment:</strong>{' '}
                  {analysis.minimumCommitment.durationLabel ?? 'Duration unspecified'}
                  {analysis.minimumCommitment.earlyExitSummary
                    ? ` — ${analysis.minimumCommitment.earlyExitSummary}`
                    : ''}
                </div>
              </div>
            )}
          </section>

          {/* 3. Cost Projections */}
          <section className="fp-section">
            <div className="fp-section-head">
              <h2>
                <Calculator size={18} aria-hidden="true" />
                Financial Commitment Projections
              </h2>
              <span className="fp-basis-tag">Calculated deterministically</span>
            </div>

            <div className="fp-projection-grid">
              {analysis.projections.map((proj) => {
                const isActive = proj.months === selectedMonths;
                return (
                  <button
                    key={proj.months}
                    type="button"
                    className={`fp-proj-card ${isActive ? 'is-active' : ''}`}
                    onClick={() => setSelectedMonths(proj.months)}
                  >
                    <span className="fp-proj-period">
                      {proj.months} month{proj.months > 1 ? 's' : ''}
                    </span>
                    <strong className="fp-proj-total">
                      {proj.totalMinor !== null
                        ? formatMinorCurrency(proj.totalMinor, proj.currency, {
                            trimZeroFraction: true,
                          })
                        : 'Cannot calculate'}
                    </strong>
                    <span className="fp-proj-meta">{proj.currency}</span>
                  </button>
                );
              })}
            </div>

            {activeProjection && (
              <div className="fp-breakdown-card">
                <div className="fp-breakdown-head">
                  <h3>
                    {activeProjection.months}-Month Projection Breakdown
                  </h3>
                  <strong>
                    {activeProjection.totalMinor !== null
                      ? formatMinorCurrency(
                          activeProjection.totalMinor,
                          activeProjection.currency
                        )
                      : 'Insufficient pricing data'}
                  </strong>
                </div>
                <ul className="fp-clean-list">
                  {activeProjection.breakdown.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>

                {activeProjection.uncertainties &&
                  activeProjection.uncertainties.length > 0 && (
                    <div className="fp-subblock">
                      <span className="fp-sublabel">Uncertainties</span>
                      <ul className="fp-clean-list fp-muted-list">
                        {activeProjection.uncertainties.map((u, i) => (
                          <li key={i}>{u}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                <div className="fp-subblock">
                  <span className="fp-sublabel">Projection Assumptions</span>
                  <ul className="fp-clean-list fp-muted-list">
                    {activeProjection.assumptions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </section>

          {/* 4. Source-Linked Findings */}
          <section className="fp-section">
            <div className="fp-section-head">
              <h2>
                <ShieldCheck size={18} aria-hidden="true" />
                Verified Source-Linked Findings ({analysis.findings.length})
              </h2>
              <div className="fp-filter-row fp-no-print">
                {(['all', 'high', 'medium', 'low', 'info'] as const).map(
                  (sev) => (
                    <button
                      key={sev}
                      type="button"
                      className={`fp-filter-chip ${severityFilter === sev ? 'is-active' : ''}`}
                      onClick={() => setSeverityFilter(sev)}
                    >
                      {sev === 'all' ? 'All' : sev}
                    </button>
                  )
                )}
              </div>
            </div>

            {filteredFindings.length === 0 ? (
              <p className="fp-empty-copy">
                No verified findings match the current filter.
              </p>
            ) : (
              <div className="fp-findings-list">
                {filteredFindings.map((finding) => (
                  <article key={finding.id} className="fp-finding-card">
                    <div className="fp-finding-tags">
                      <span className="fp-badge">{finding.category}</span>
                      <span
                        className={`fp-badge ${finding.severity === 'high' ? 'fp-badge-ink' : ''}`}
                      >
                        {finding.severity} severity
                      </span>
                      <span className="fp-badge">
                        {finding.confidence} confidence
                      </span>
                    </div>
                    <h3>{finding.title}</h3>
                    <p>{finding.explanation}</p>
                    <p className="fp-why-matters">
                      <strong>Why it matters:</strong> {finding.whyItMatters}
                    </p>
                    {finding.evidence.map((ev, idx) => (
                      <blockquote key={idx} className="fp-quote">
                        “{ev.quote}”
                        <footer>
                          <span>
                            {ev.pageNumber
                              ? `Page ${ev.pageNumber}`
                              : 'Source text'}
                            {ev.section ? ` · ${ev.section}` : ''}
                          </span>
                          {ev.verified !== false && (
                            <span className="fp-verified-tag">
                              <CheckCircle2 size={12} aria-hidden="true" />
                              Exact quote verified
                            </span>
                          )}
                        </footer>
                      </blockquote>
                    ))}
                  </article>
                ))}
              </div>
            )}

            {analysis.unverifiedFindings &&
              analysis.unverifiedFindings.length > 0 && (
                <div className="fp-unverified-box">
                  <button
                    type="button"
                    className="fp-inline-link"
                    onClick={() => setShowUnverified((v) => !v)}
                  >
                    {showUnverified ? 'Hide' : 'Inspect'}{' '}
                    {analysis.unverifiedFindings.length} excluded unverified AI
                    observation
                    {analysis.unverifiedFindings.length === 1 ? '' : 's'}
                  </button>
                  {showUnverified && (
                    <ul className="fp-clean-list fp-muted-list" style={{ marginTop: '10px' }}>
                      {analysis.unverifiedFindings.map((uf) => (
                        <li key={uf.id}>
                          <strong>{uf.title}:</strong> Excluded because the exact
                          quotation could not be matched in your document text.
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
          </section>

          {/* 5. Cancellation Intelligence & Interactive Checklist */}
          <section className="fp-section">
            <div className="fp-section-head">
              <h2>
                <ClipboardCheck size={18} aria-hidden="true" />
                Cancellation Intelligence &amp; Checklist
              </h2>
              <span className="fp-basis-tag">
                {completedCount}/{checklist.length} checked
              </span>
            </div>

            {analysis.cancellation?.avoidableCostBasis && (
              <div className="fp-callout" style={{ marginBottom: '14px' }}>
                <Calculator size={16} aria-hidden="true" />
                <div>
                  <strong>Avoidable next charge:</strong>{' '}
                  {analysis.cancellation.avoidableCostBasis}
                </div>
              </div>
            )}

            {analysis.cancellation && (
              <div className="fp-detail-grid" style={{ marginBottom: '16px' }}>
                <div className="fp-detail-box">
                  <h3>How to Cancel</h3>
                  <p>
                    {analysis.cancellation.method ??
                      'Not specified in the provided terms.'}
                  </p>
                </div>
                <div className="fp-detail-box">
                  <h3>Notice &amp; Deadline</h3>
                  <p>
                    {analysis.cancellation.deadlineOrTrigger ??
                      analysis.cancellation.noticeSummary ??
                      'Not specified in the provided terms.'}
                  </p>
                </div>
                <div className="fp-detail-box">
                  <h3>Effect on Renewal &amp; Access</h3>
                  <p>
                    {analysis.cancellation.stopsRenewalImmediately === true
                      ? 'Stops future renewals. '
                      : analysis.cancellation.stopsRenewalImmediately === false
                        ? 'May not stop the immediately upcoming renewal. '
                        : 'Renewal cutoff effect not specified. '}
                    {analysis.cancellation.accessContinuesAfterCancellation ===
                    true
                      ? 'Access continues until the end of the current paid period.'
                      : analysis.cancellation
                            .accessContinuesAfterCancellation === false
                        ? 'Access stops immediately upon cancellation.'
                        : 'Post-cancellation access duration not specified.'}
                  </p>
                </div>
                <div className="fp-detail-box">
                  <h3>Current-Period Refundability</h3>
                  <p>
                    {analysis.cancellation.currentPeriodRefundable === true
                      ? analysis.cancellation.refundConditionSummary ??
                        'Refundable under stated conditions.'
                      : analysis.cancellation.currentPeriodRefundable === false
                        ? analysis.cancellation.refundConditionSummary ??
                          'Non-refundable for the current paid period.'
                        : 'Not specified in the provided terms.'}
                  </p>
                </div>
              </div>
            )}

            <ul className="fp-checklist">
              {checklist.map((item) => {
                const isDone = Boolean(checkedIds[item.id]);
                return (
                  <li
                    key={item.id}
                    className={`fp-check-row ${isDone ? 'is-done' : ''}`}
                  >
                    <button
                      type="button"
                      className="fp-check-btn"
                      onClick={() => toggleChecklistItem(item.id)}
                      aria-pressed={isDone}
                    >
                      <span className="fp-checkbox-ui" aria-hidden="true">
                        {isDone && <Check size={13} />}
                      </span>
                      <div className="fp-check-copy">
                        <div className="fp-check-title-row">
                          <strong>{item.step}</strong>
                          <span className="fp-badge">{item.basis}</span>
                        </div>
                        <p>{item.detail}</p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* 6. Missing Info, Ambiguities, Assumptions & Questions */}
          <section className="fp-section fp-two-col">
            <div className="fp-panel-box">
              <h2>
                <AlertTriangle size={17} aria-hidden="true" />
                Missing Information
              </h2>
              {analysis.missingInformation.length > 0 ? (
                <ul className="fp-clean-list">
                  {analysis.missingInformation.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              ) : (
                <p className="fp-empty-copy">No major gaps flagged.</p>
              )}

              {analysis.ambiguities && analysis.ambiguities.length > 0 && (
                <div className="fp-subblock">
                  <span className="fp-sublabel">Potential Ambiguities</span>
                  <ul className="fp-clean-list fp-muted-list">
                    {analysis.ambiguities.map((amb, i) => (
                      <li key={i}>{amb}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <div className="fp-panel-box">
              <h2>
                <HelpCircle size={17} aria-hidden="true" />
                Questions to Ask Before Committing
              </h2>
              {analysis.questionsToAsk && analysis.questionsToAsk.length > 0 ? (
                <ul className="fp-clean-list">
                  {analysis.questionsToAsk.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              ) : (
                <p className="fp-empty-copy">
                  Confirm cancellation deadline, exact final tax amount, and
                  refund rules before paying.
                </p>
              )}

              <div className="fp-subblock">
                <span className="fp-sublabel">Assumptions &amp; Analytical Basis</span>
                <ul className="fp-clean-list fp-muted-list">
                  {analysis.assumptions.map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>

          <footer className="fp-footer">
            <span>
              {analysis.meta?.disclaimer ??
                'FinePrint is a decision-intelligence tool, not legal or financial advice.'}
            </span>
            <button
              type="button"
              className="fp-inline-link fp-no-print"
              onClick={onExport}
            >
              Export report
            </button>
          </footer>
        </main>
      </div>
    );
  };

  if (stage === 'extracting' || stage === 'analyzing') {
    return renderLoading();
  }
  if (stage === 'complete' && analysis) {
    return renderReport();
  }
  return renderLandingAndInput();
}
