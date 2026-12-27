import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileBarChart,
  FileText,
  Home,
  LayoutGrid,
  RotateCcw,
  Scale,
  Upload,
  X,
} from 'lucide-react';
import { ConsentModal } from '@/components/app-shell/ConsentModal';
import { buildSampleComparisonRentalB } from '@/data/demoRental';
import { useDocumentAnalyzer } from '@/hooks/useDocumentAnalyzer';
import { formatMinorCurrency, getMinorUnitFactor } from '@/lib/formatters';
import { simulateRentalExit } from '@/lib/rentalCalculator';
import { compareRentalAgreements } from '@/lib/rentalComparison';
import { DOCUMENT_CATEGORY_CONFIGS } from '@/types/documents';
import type { RentalAnalysis } from '@/types/rental';
import type { Finding } from '@/types/subscription';
import { ModuleExportModal } from './ModuleExportModal';

const scrollTo = (id: string) =>
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

function fmtMoney(minor: number | null | undefined, currency: string | null | undefined) {
  if (minor === null || minor === undefined) return 'Not specified';
  return formatMinorCurrency(minor, currency, { trimZeroFraction: true });
}

function FindingCard({ f }: { f: Finding }) {
  const quote = f.evidence.map((e) => e.quote).join('\n\n');
  const page = f.evidence[0]?.pageNumber;
  return (
    <article className="fp-finding" data-severity={f.severity.toLowerCase()}>
      <span className="fp-tag">
        {f.category} · Severity: {f.severity}
      </span>
      <h3>{f.title}</h3>
      <p>{f.explanation}</p>
      {f.whyItMatters && (
        <p>
          <strong>Why it matters. </strong>
          {f.whyItMatters}
        </p>
      )}
      {quote ? (
        <details>
          <summary>Read the original clause</summary>
          <blockquote>{quote}</blockquote>
        </details>
      ) : (
        <p className="fp-muted">No source quotation supplied.</p>
      )}
      <p className="fp-meta">
        <span>{page != null ? `PDF page ${page}` : 'No page reference'}</span>
        <span>Confidence: {f.confidence}</span>
      </p>
    </article>
  );
}

function RentalReport({
  a,
  onExport,
  onReset,
}: {
  a: RentalAnalysis;
  onExport: () => void;
  onReset: () => void;
}) {
  const [activePill, setActivePill] = useState('rent-top');
  const [copied, setCopied] = useState('');

  // Exit simulator inputs
  const [moveOutMonth, setMoveOutMonth] = useState(4);
  const [givesNotice, setGivesNotice] = useState(true);
  const [assumedDamageInput, setAssumedDamageInput] = useState('0');

  // Agreement comparison inputs
  const [draftB, setDraftB] = useState<RentalAnalysis | null>(null);
  const [compareText, setCompareText] = useState('');
  const [compareConsent, setCompareConsent] = useState(false);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState('');

  const factor = getMinorUnitFactor(a.currency);
  const c = a.computedCosts;

  const exitResult = useMemo(
    () =>
      simulateRentalExit(a, {
        moveOutMonth,
        givesFullNotice: givesNotice,
        assumedDamageDeductionMinor: Math.max(
          0,
          Math.round((Number(assumedDamageInput) || 0) * factor)
        ),
      }),
    [a, assumedDamageInput, factor, givesNotice, moveOutMonth]
  );

  const comparison = useMemo(
    () => (draftB ? compareRentalAgreements(a, draftB) : null),
    [a, draftB]
  );

  const jump = (id: string) => {
    setActivePill(id);
    scrollTo(id);
  };

  const copyQuestions = async () => {
    try {
      await navigator.clipboard.writeText(a.questionsToAsk.join('\n'));
      setCopied('Questions copied');
    } catch {
      setCopied('Copy failed. Select the questions in the report below.');
    }
  };

  const runLiveRentalCompare = async () => {
    if (!compareConsent || compareText.trim().length < 20) return;
    setCompareLoading(true);
    setCompareError('');
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentType: 'rental',
          sourceType: 'text',
          fileName: 'comparison-agreement-b.txt',
          pages: [{ pageNumber: null, text: compareText.trim() }],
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
            : 'Could not analyse Agreement B.'
        );
        return;
      }
      if (!payload || !('documentType' in payload) || payload.documentType !== 'rental') {
        setCompareError('Unexpected response format.');
        return;
      }
      setDraftB(payload as RentalAnalysis);
    } catch {
      setCompareError('Network error while contacting /api/analyze.');
    } finally {
      setCompareLoading(false);
    }
  };

  const maxCost = Math.max(
    1,
    c?.totalTwelveMonthsRentAndMaintMinor ?? 0,
    c?.totalSixMonthsRentAndMaintMinor ?? 0,
    c?.initialUpfrontMinor ?? 0
  );

  const bars = [
    { label: 'Upfront', minor: c?.initialUpfrontMinor ?? null },
    { label: '6 months', minor: c?.totalSixMonthsRentAndMaintMinor ?? null },
    { label: '12 months', minor: c?.totalTwelveMonthsRentAndMaintMinor ?? null, solid: true },
  ];

  return (
    <div className="fp-report">
      <div className="fp-nav" style={{ paddingLeft: 0, paddingRight: 0 }}>
        <div className="fp-pills">
          {([
            ['rent-top', 'Overview', LayoutGrid],
            ['rent-findings', 'Findings', AlertCircle],
            ['rent-sim', 'Exit & Compare', Scale],
            ['rent-paper', 'Report', FileBarChart],
          ] as const).map(([id, label, Icon]) => (
            <button
              key={id}
              className={activePill === id ? 'fps-pill-active' : 'fps-pill-inactive'}
              onClick={() => jump(id)}
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </div>
        <button className="fp-btn" onClick={onReset}>
          New agreement
        </button>
      </div>

      <header id="rent-top" className="fp-head">
        <div>
          <h1>Rental Overview</h1>
          <p>
            {[
              a.propertyLabel || 'Unnamed property',
              a.currency || 'Not specified',
              a.analysisSource === 'demo'
                ? 'Sample Analysis (Demo Mode — fictional lease, no API key)'
                : `Complete (${a.verificationSummary.verifiedQuotes}/${a.verificationSummary.totalQuotesChecked} quotes verified verbatim)`,
            ].join(', ')}
          </p>
        </div>
      </header>

      {a.analysisSource === 'demo' && (
        <div className="fpm-banner">
          <strong>SAMPLE ANALYSIS (DEMO MODE):</strong> Fictional Maple Residency
          rental agreement analysed offline using FinePrint’s deterministic calculator.
        </div>
      )}

      <div className="fp-board">
        <div className="fp-tile fp-span8">
          <h2>Rental cost projection</h2>
          <div className="fp-chart" style={{ marginTop: '1rem' }}>
            {bars.map((b) => (
              <div key={b.label}>
                <i
                  className={b.solid ? 'fp-solid' : ''}
                  style={{
                    height:
                      b.minor !== null && b.minor > 0
                        ? `${3 + (b.minor / maxCost) * 8}rem`
                        : '3rem',
                  }}
                >
                  {fmtMoney(b.minor, a.currency)}
                </i>
                <span>{b.label}</span>
              </div>
            ))}
          </div>
          {c && (
            <div className="fpm-subcard">
              <strong>Upfront cash breakdown: {fmtMoney(c.initialUpfrontMinor, c.currency)}</strong>
              {c.initialUpfrontBreakdown.map((item, idx) => (
                <p key={idx} className="fp-line">
                  <span>{item.label}</span>
                  <span>{fmtMoney(item.amountMinor, c.currency)}</span>
                </p>
              ))}
              {c.yearTwoMonthlyRentWithEscalationMinor !== null && (
                <p className="fp-muted" style={{ marginTop: '0.6rem' }}>
                  With {a.financials.annualEscalationPercent}% annual escalation, Year 2
                  rent rises to{' '}
                  <strong>
                    {fmtMoney(c.yearTwoMonthlyRentWithEscalationMinor, c.currency)}/mo
                  </strong>{' '}
                  (+{fmtMoney(c.yearTwoAnnualEscalationImpactMinor, c.currency)}/year).
                </p>
              )}
            </div>
          )}
        </div>

        <div className="fp-tile fp-span4 fp-card">
          <span>Monthly rent</span>
          <b className="fp-big">{fmtMoney(a.financials.monthlyRentMinor, a.currency)}</b>
          <span>
            Security deposit:{' '}
            {fmtMoney(a.deposit.depositAmountMinor ?? a.financials.securityDepositMinor, a.currency)}
          </span>
          <div className="fp-dock" style={{ marginTop: 'auto' }}>
            <button onClick={() => jump('rent-sim')}>
              <Home />
              Exit Sim
            </button>
            <button onClick={() => jump('rent-findings')}>
              <AlertCircle />
              Findings
            </button>
            <button onClick={copyQuestions} disabled={!a.questionsToAsk.length}>
              {copied === 'Questions copied' ? <Check /> : <Copy />}
              {copied === 'Questions copied' ? 'Copied' : 'Questions'}
            </button>
            <button onClick={onExport}>
              <Download />
              Export
            </button>
          </div>
        </div>

        <div className="fp-tile fp-span4">
          <h2>Key tenancy rules</h2>
          <div className="fp-vaults">
            <div className="fp-v0">
              <span>Lock-in</span>
              <b>
                {a.tenancy.lockInMonths !== null
                  ? `${a.tenancy.lockInMonths} months`
                  : 'Not specified'}
              </b>
            </div>
            <div className="fp-v1">
              <span>Notice</span>
              <b>
                {a.tenancy.noticePeriodMonths !== null
                  ? `${a.tenancy.noticePeriodMonths} months`
                  : a.tenancy.noticePeriodDays !== null
                    ? `${a.tenancy.noticePeriodDays} days`
                    : 'Not specified'}
              </b>
            </div>
            <div className="fp-v2">
              <span>Escalation</span>
              <b>
                {a.financials.annualEscalationPercent !== null
                  ? `${a.financials.annualEscalationPercent}% / yr`
                  : 'Not specified'}
              </b>
            </div>
            <div className="fp-v3">
              <span>Deposit refund</span>
              <b>
                {a.deposit.refundDeadlineDays !== null
                  ? `${a.deposit.refundDeadlineDays} days`
                  : 'Not specified'}
              </b>
            </div>
          </div>
        </div>

        <div className="fp-tile fp-span8">
          <h2>Security deposit &amp; maintenance rules</h2>
          <dl className="fp-facts">
            <div>
              <dt>Refund conditions</dt>
              <dd>{a.deposit.refundConditionsSummary || 'Not specified'}</dd>
            </div>
            <div>
              <dt>Permitted deductions</dt>
              <dd>
                {a.deposit.permittedDeductions.length
                  ? a.deposit.permittedDeductions.join(', ')
                  : 'Not specified'}
              </dd>
            </div>
            <div>
              <dt>Maintenance &amp; repairs</dt>
              <dd>{a.tenancy.maintenanceResponsibilitiesSummary || 'Not specified'}</dd>
            </div>
            <div>
              <dt>Utilities</dt>
              <dd>{a.financials.utilityResponsibilitiesSummary || 'Not specified'}</dd>
            </div>
          </dl>
        </div>
      </div>

      <section id="rent-findings">
        <h2>What you should know.</h2>
        <div className="fp-grid">
          {a.findings.map((f) => (
            <FindingCard key={f.id} f={f} />
          ))}
        </div>
      </section>

      <section id="rent-sim" className="fp-tile">
        <h2>Rental exit simulator</h2>
        <p className="fp-muted">
          Choose a hypothetical move-out month to estimate lock-in, notice, and deposit exposure.
        </p>
        <div className="fpm-form-grid">
          <label className="fpm-field">
            <span>Move-out month: Month {moveOutMonth}</span>
            <input
              type="range"
              min={1}
              max={24}
              value={moveOutMonth}
              onChange={(e) => setMoveOutMonth(Number(e.target.value))}
            />
          </label>
          <label className="fpm-field">
            <span>Assumed documented damage ({a.currency || 'INR'})</span>
            <input
              type="number"
              min={0}
              value={assumedDamageInput}
              onChange={(e) => setAssumedDamageInput(e.target.value)}
            />
          </label>
        </div>
        <label className="fpm-toggle">
          <input
            type="checkbox"
            checked={givesNotice}
            onChange={(e) => setGivesNotice(e.target.checked)}
          />
          <span>Assume I give full written notice before moving out</span>
        </label>

        <div
          className={`fpm-banner ${
            exitResult.basis === 'uncertain'
              ? 'fpm-banner-lilac'
              : exitResult.inLockIn === true || (exitResult.noticeObligationMinor ?? 0) > 0
                ? 'fpm-banner-peach'
                : 'fpm-banner-mint'
          }`}
          role="status"
          style={{ marginTop: '1rem' }}
        >
          <strong>{exitResult.verdictTitle}</strong>
          <p style={{ margin: '0.35rem 0 0' }}>{exitResult.explanation}</p>
        </div>

        <dl className="fp-facts">
          <div>
            <dt>Rent paid through Month {moveOutMonth}</dt>
            <dd>{fmtMoney(exitResult.rentPaidThroughMoveOutMinor, exitResult.currency)}</dd>
          </div>
          <div>
            <dt>Remaining lock-in obligation</dt>
            <dd>{fmtMoney(exitResult.remainingLockInObligationMinor, exitResult.currency)}</dd>
          </div>
          <div>
            <dt>Notice shortfall exposure</dt>
            <dd>{fmtMoney(exitResult.noticeObligationMinor, exitResult.currency)}</dd>
          </div>
          <div>
            <dt>Est. total exit deductions</dt>
            <dd>{fmtMoney(exitResult.totalEstimatedExitCostMinor, exitResult.currency)}</dd>
          </div>
          <div>
            <dt>Est. refundable deposit</dt>
            <dd>{fmtMoney(exitResult.estimatedRefundableDepositMinor, exitResult.currency)}</dd>
          </div>
          <div>
            <dt>Additional out-of-pocket</dt>
            <dd>{fmtMoney(exitResult.estimatedAdditionalOutOfPocketMinor, exitResult.currency)}</dd>
          </div>
        </dl>

        <p className="fp-muted">{exitResult.guaranteedVsEstimatedNote}</p>
        {exitResult.uncertainties.length > 0 && (
          <ul className="fp-list fp-muted">
            {exitResult.uncertainties.map((u, idx) => (
              <li key={idx}>{u}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="fp-tile">
        <h2>Compare two rental agreements</h2>
        <div className="fp-actions fpm-no-print">
          <button
            className="fp-btn"
            onClick={() => setDraftB(buildSampleComparisonRentalB())}
          >
            Load sample revised Draft B
          </button>
          {draftB && (
            <button className="fp-btn fp-ghost" onClick={() => setDraftB(null)}>
              Clear comparison
            </button>
          )}
        </div>

        <details className="fpm-compare-box fpm-no-print">
          <summary>Or paste another rental draft to analyse live via Gemini</summary>
          <textarea
            rows={5}
            value={compareText}
            onChange={(e) => setCompareText(e.target.value)}
            placeholder="Paste Agreement B text here..."
            style={{ marginTop: '0.75rem' }}
          />
          <label className="fpm-toggle">
            <input
              type="checkbox"
              checked={compareConsent}
              onChange={(e) => setCompareConsent(e.target.checked)}
            />
            <span>I consent to sending Agreement B text to Google Gemini for comparison.</span>
          </label>
          <button
            className="fp-btn"
            disabled={!compareConsent || compareLoading || compareText.trim().length < 20}
            onClick={() => void runLiveRentalCompare()}
          >
            {compareLoading ? 'Analysing Draft B…' : 'Analyse & Compare Draft B'}
          </button>
          {compareError && <p role="alert">{compareError}</p>}
        </details>

        {comparison && (
          <div style={{ marginTop: '1.25rem' }}>
            <div className="fpm-banner fpm-banner-mint">
              <strong>{comparison.summary}</strong>
            </div>
            <div className="fpm-table-wrap">
              <table className="fpm-table">
                <thead>
                  <tr>
                    <th>Term</th>
                    <th>{comparison.agreementALabel}</th>
                    <th>{comparison.agreementBLabel}</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.rows.map((r) => (
                    <tr key={r.label} className={r.changed ? 'is-changed' : ''}>
                      <td>{r.label}</td>
                      <td>{r.agreementAValue}</td>
                      <td>{r.agreementBValue}</td>
                      <td className="fp-muted">{r.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section id="rent-paper" className="fp-paper">
        <h2>Your rental report</h2>
        <p>{a.propertyLabel || 'Rental Agreement'}</p>
        <h3>Tenancy conditions</h3>
        <dl className="fp-facts">
          <div><dt>Subletting</dt><dd>{a.tenancy.sublettingSummary || 'Not specified'}</dd></div>
          <div><dt>Pets</dt><dd>{a.tenancy.petPolicySummary || 'Not specified'}</dd></div>
          <div><dt>Occupancy / guests</dt><dd>{a.tenancy.occupancyAndGuestSummary || 'Not specified'}</dd></div>
          <div><dt>Painting &amp; cleaning</dt><dd>{a.tenancy.paintingAndCleaningSummary || 'Not specified'}</dd></div>
          <div><dt>Inspection</dt><dd>{a.deposit.inspectionRequirementsSummary || 'Not specified'}</dd></div>
          <div><dt>Dispute resolution</dt><dd>{a.deposit.disputeResolutionSummary || 'Not specified'}</dd></div>
        </dl>
        <h3>Questions to ask before signing</h3>
        <ul className="fp-list">
          {a.questionsToAsk.map((q, i) => <li key={i}>{q}</li>)}
        </ul>
        <h3>Missing information &amp; ambiguities</h3>
        <ul className="fp-list">
          {[...a.missingInformation, ...a.ambiguities].map((m, i) => <li key={i}>{m}</li>)}
        </ul>
        <h3>Items requiring professional review</h3>
        <ul className="fp-list">
          {a.itemsRequiringProfessionalReview.map((p, i) => <li key={i}>{p}</li>)}
        </ul>
        <div className="fp-actions">
          <button className="fp-btn" onClick={onExport}>
            <Download size={18} /> Export report
          </button>
          <button className="fp-btn fp-ghost" onClick={onReset}>
            Analyse another lease
          </button>
        </div>
      </section>
    </div>
  );
}

export function RentalModule() {
  const analyzer = useDocumentAnalyzer('rental');
  const [mode, setMode] = useState<'pdf' | 'text'>('pdf');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const cfg = DOCUMENT_CATEGORY_CONFIGS.rental;

  const pick = (f?: File) => {
    if (!f) return;
    const ok = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    setFile(ok ? f : null);
    setProblem(ok ? '' : 'That file is not a PDF. Choose a .pdf file.');
  };

  return (
    <div className="fp">
      <main style={{ paddingTop: '1.25rem' }}>
        {analyzer.stage === 'idle' && (
          <>
            <section className="fp-hero">
              <h1>Know your deposit risk before signing.</h1>
              <p className="fp-small">{cfg.tagline}</p>
              <p className="fp-lede">{cfg.description}</p>
              <div className="fp-actions">
                <button className="fp-btn" onClick={() => scrollTo('rent-input')}>
                  Analyse a lease
                </button>
                <button className="fp-btn fp-ghost" onClick={analyzer.onLoadDemo}>
                  {cfg.demoButtonLabel}
                </button>
              </div>
            </section>

            <section id="rent-input" className="fp-input">
              <h2>Upload or paste your rental agreement.</h2>
              <div className="fp-tabs">
                <button aria-pressed={mode === 'pdf'} onClick={() => setMode('pdf')}>
                  Upload PDF
                </button>
                <button aria-pressed={mode === 'text'} onClick={() => setMode('text')}>
                  Paste lease terms
                </button>
              </div>
              <p className="fp-privacy">
                Your document is reviewed locally first. Nothing is sent to Gemini until you give explicit consent.
              </p>
              {mode === 'pdf' ? (
                <>
                  <div
                    className="fp-drop"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      pick(e.dataTransfer.files[0]);
                    }}
                  >
                    <Upload size={32} aria-hidden />
                    <p>Drag your rental PDF here</p>
                    <button className="fp-btn fp-ghost" onClick={() => ref.current?.click()}>
                      Select file
                    </button>
                    <small>Accepted format: PDF (up to 10 MB)</small>
                    <input
                      ref={ref}
                      type="file"
                      accept=".pdf,application/pdf"
                      hidden
                      onChange={(e) => pick(e.target.files?.[0])}
                    />
                  </div>
                  {problem && <p role="alert">{problem}</p>}
                  {file && (
                    <div className="fp-file">
                      <FileText aria-hidden />
                      <span>{file.name}</span>
                      <button
                        onClick={() => {
                          setFile(null);
                          setProblem('');
                          if (ref.current) ref.current.value = '';
                        }}
                        aria-label="Remove file"
                      >
                        <X />
                      </button>
                    </div>
                  )}
                  <button
                    className="fp-btn"
                    disabled={!file}
                    onClick={() => file && analyzer.onAnalyzeFile(file)}
                  >
                    Analyse lease PDF
                  </button>
                </>
              ) : (
                <>
                  <textarea
                    rows={10}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder={cfg.inputPlaceholder}
                  />
                  <p className="fp-muted">{text.length.toLocaleString()} characters</p>
                  <button
                    className="fp-btn"
                    disabled={!text.trim()}
                    onClick={() => analyzer.onAnalyzeText(text.trim())}
                  >
                    Analyse lease terms
                  </button>
                </>
              )}
              <button className="fp-link" onClick={analyzer.onLoadDemo}>
                {cfg.demoButtonLabel}
              </button>
            </section>
          </>
        )}

        {(analyzer.stage === 'extracting' || analyzer.stage === 'analyzing') && (
          <section className="fp-state" role="status">
            <h1>
              {analyzer.stage === 'extracting'
                ? 'Extracting lease pages'
                : 'Checking lock-in, notice & deposit terms'}
            </h1>
            <div className="fp-progress" aria-hidden />
            <p>Matching exact clause quotations and computing housing costs…</p>
          </section>
        )}

        {analyzer.stage === 'complete' && analyzer.analysis && (
          <RentalReport
            a={analyzer.analysis}
            onExport={analyzer.onExport}
            onReset={analyzer.onReset}
          />
        )}

        {analyzer.stage === 'error' && (
          <section className="fp-state" role="alert">
            <h1>We couldn’t finish the rental report.</h1>
            <p>{analyzer.error || 'Please try again.'}</p>
            <button className="fp-btn" onClick={analyzer.onReset}>
              <RotateCcw size={18} /> Try again
            </button>
          </section>
        )}
      </main>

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

      {analyzer.isExportOpen && analyzer.analysis && (
        <ModuleExportModal
          analysis={analyzer.analysis}
          onClose={analyzer.closeExport}
        />
      )}
    </div>
  );
}
