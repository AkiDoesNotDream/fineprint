import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileBarChart,
  FileText,
  LayoutGrid,
  RotateCcw,
  Scale,
  Upload,
  X,
} from 'lucide-react';
import { ConsentModal } from '@/components/app-shell/ConsentModal';
import { buildSampleComparisonOfferB } from '@/data/demoEmployment';
import { useDocumentAnalyzer } from '@/hooks/useDocumentAnalyzer';
import {
  estimateMonthlyTakeHome,
  simulateEmploymentExit,
} from '@/lib/employmentCalculator';
import { compareEmploymentOffers } from '@/lib/employmentComparison';
import { formatMinorCurrency, getMinorUnitFactor } from '@/lib/formatters';
import { DOCUMENT_CATEGORY_CONFIGS } from '@/types/documents';
import type { EmploymentAnalysis } from '@/types/employment';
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

function EmploymentReport({
  a,
  onExport,
  onReset,
}: {
  a: EmploymentAnalysis;
  onExport: () => void;
  onReset: () => void;
}) {
  const [activePill, setActivePill] = useState('emp-top');
  const [copied, setCopied] = useState('');

  // Take-home user assumptions (explicit — never invented!)
  const [includePf, setIncludePf] = useState(true);
  const [pfAnnualInput, setPfAnnualInput] = useState(
    a.compensation.employerPfAnnualMinor !== null
      ? String(Math.round(a.compensation.employerPfAnnualMinor / getMinorUnitFactor(a.currency)))
      : '21600'
  );
  const [ptMonthlyInput, setPtMonthlyInput] = useState('200');
  const [taxAnnualInput, setTaxAnnualInput] = useState('0');
  const [otherMonthlyInput, setOtherMonthlyInput] = useState('0');
  const [taxRegime, setTaxRegime] = useState('New Tax Regime (user assumption)');

  // What-if exit simulator state
  const [joiningDate, setJoiningDate] = useState('2026-06-01');
  const [resignationDate, setResignationDate] = useState('2026-10-01');
  const [servesNotice, setServesNotice] = useState(true);

  // Offer comparison state
  const [offerB, setOfferB] = useState<EmploymentAnalysis | null>(null);
  const [compareText, setCompareText] = useState('');
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareError, setCompareError] = useState('');
  const [compareConsent, setCompareConsent] = useState(false);

  const factor = getMinorUnitFactor(a.currency);
  const comp = a.computedCompensation;

  const takeHome = useMemo(
    () =>
      estimateMonthlyTakeHome(a.compensation, {
        includeEmployeePf: includePf,
        employeePfAnnualMinor:
          pfAnnualInput.trim() === ''
            ? null
            : Math.max(0, Math.round(Number(pfAnnualInput) * factor)),
        professionalTaxMonthlyMinor: Math.max(
          0,
          Math.round((Number(ptMonthlyInput) || 0) * factor)
        ),
        incomeTaxAnnualMinor:
          taxAnnualInput.trim() === ''
            ? null
            : Math.max(0, Math.round(Number(taxAnnualInput) * factor)),
        otherMonthlyDeductionsMinor: Math.max(
          0,
          Math.round((Number(otherMonthlyInput) || 0) * factor)
        ),
        taxRegimeLabel: taxRegime,
      }),
    [a.compensation, factor, includePf, otherMonthlyInput, pfAnnualInput, ptMonthlyInput, taxAnnualInput, taxRegime]
  );

  const whatIf = useMemo(
    () =>
      simulateEmploymentExit(a, {
        joiningDate,
        resignationDate,
        servesFullNotice: servesNotice,
      }),
    [a, joiningDate, resignationDate, servesNotice]
  );

  const comparison = useMemo(
    () => (offerB ? compareEmploymentOffers(a, offerB) : null),
    [a, offerB]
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

  const runLiveOfferBCompare = async () => {
    if (!compareConsent || compareText.trim().length < 20) return;
    setCompareLoading(true);
    setCompareError('');
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentType: 'employment',
          sourceType: 'text',
          fileName: 'comparison-offer-b.txt',
          pages: [{ pageNumber: null, text: compareText.trim() }],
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
            : 'Could not analyse Offer B.'
        );
        return;
      }
      if (!payload || !('documentType' in payload) || payload.documentType !== 'employment') {
        setCompareError('Unexpected response format.');
        return;
      }
      setOfferB(payload as EmploymentAnalysis);
    } catch {
      setCompareError('Network error while contacting /api/analyze.');
    } finally {
      setCompareLoading(false);
    }
  };

  const maxBar = Math.max(
    1,
    a.compensation.headlineCtcAnnualMinor ?? 0,
    comp?.guaranteedCashAnnualMinor ?? 0
  );

  const bars: { label: string; minor: number | null; solid?: boolean }[] = [
    { label: 'Headline CTC', minor: a.compensation.headlineCtcAnnualMinor },
    { label: 'Guaranteed', minor: comp?.guaranteedCashAnnualMinor ?? null, solid: true },
    { label: 'Variable', minor: comp?.variableAnnualMinor ?? null },
    { label: 'Benefits/Bonus', minor: (comp?.employerBenefitsAndContribAnnualMinor ?? 0) + (a.compensation.joiningBonusMinor ?? 0) },
  ];

  const o = a.obligations;

  return (
    <div className="fp-report">
      <div className="fp-nav" style={{ paddingLeft: 0, paddingRight: 0 }}>
        <div className="fp-pills">
          {([
            ['emp-top', 'Overview', LayoutGrid],
            ['emp-findings', 'Findings', AlertCircle],
            ['emp-sim', 'What-If & Compare', Scale],
            ['emp-paper', 'Report', FileBarChart],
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
          New offer
        </button>
      </div>

      <header id="emp-top" className="fp-head">
        <div>
          <h1>Employment Overview</h1>
          <p>
            {[
              a.companyName || 'Not specified',
              a.roleTitle || 'Not specified',
              a.currency || 'Not specified',
              a.analysisSource === 'demo'
                ? 'Sample Analysis (Demo Mode — fictional offer, no API key)'
                : `Complete (${a.verificationSummary.verifiedQuotes}/${a.verificationSummary.totalQuotesChecked} quotes verified verbatim)`,
            ].join(', ')}
          </p>
        </div>
      </header>

      {a.analysisSource === 'demo' && (
        <div className="fpm-banner">
          <strong>SAMPLE ANALYSIS (DEMO MODE):</strong> Fictional Northstar Labs
          offer letter analysed offline using FinePrint’s deterministic calculator.
        </div>
      )}

      <div className="fp-board">
        <div className="fp-tile fp-span8">
          <h2>Guaranteed cash vs Headline CTC</h2>
          <div className="fp-chart" style={{ marginTop: '1rem' }}>
            {bars.map((b) => (
              <div key={b.label}>
                <i
                  className={b.solid ? 'fp-solid' : ''}
                  style={{
                    height:
                      b.minor !== null && b.minor > 0
                        ? `${3 + (b.minor / maxBar) * 8}rem`
                        : '3rem',
                  }}
                >
                  {fmtMoney(b.minor, a.currency)}
                </i>
                <span>{b.label}</span>
              </div>
            ))}
          </div>
          {comp && <p className="fp-muted">{comp.reconciliationNote}</p>}
          {comp?.uncertainties.length ? (
            <ul className="fp-list fp-muted">
              {comp.uncertainties.map((u, i) => (
                <li key={i}>{u}</li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="fp-tile fp-span4 fp-card">
          <span>Guaranteed annual cash (fixed)</span>
          <b className="fp-big">{fmtMoney(comp?.guaranteedCashAnnualMinor, a.currency)}</b>
          <span>
            {fmtMoney(comp?.fixedMonthlyGrossMinor, a.currency)} gross / month
            <br />
            (Headline CTC: {fmtMoney(a.compensation.headlineCtcAnnualMinor, a.currency)})
          </span>
          <div className="fp-dock" style={{ marginTop: 'auto' }}>
            <button onClick={() => jump('emp-sim')}>
              <Scale />
              Simulate
            </button>
            <button onClick={() => jump('emp-findings')}>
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
          <h2>Key obligations</h2>
          <div className="fp-vaults">
            <div className="fp-v0">
              <span>Probation</span>
              <b>{o.probationPeriodDays !== null ? `${o.probationPeriodDays} days` : 'Not specified'}</b>
            </div>
            <div className="fp-v1">
              <span>Notice period</span>
              <b>{o.noticePeriodDays !== null ? `${o.noticePeriodDays} days` : 'Not specified'}</b>
            </div>
            <div className="fp-v2">
              <span>Bonus clawback</span>
              <b>
                {o.joiningBonusRepaymentDays !== null
                  ? `${o.joiningBonusRepaymentDays} days`
                  : 'Not specified'}
              </b>
            </div>
            <div className="fp-v3">
              <span>Service bond</span>
              <b>
                {o.serviceBondDurationDays !== null
                  ? `${o.serviceBondDurationDays} days`
                  : 'None stated'}
              </b>
            </div>
          </div>
        </div>

        <div className="fp-tile fp-span8">
          <h2>Estimated monthly take-home (assumption-driven)</h2>
          <p className="fp-muted">{takeHome.disclaimer}</p>
          <div className="fpm-form-grid">
            <label className="fpm-field">
              <span>Employee PF / year ({a.currency || 'INR'})</span>
              <input
                type="number"
                min={0}
                value={pfAnnualInput}
                disabled={!includePf}
                onChange={(e) => setPfAnnualInput(e.target.value)}
              />
            </label>
            <label className="fpm-field">
              <span>Professional tax / mo</span>
              <input
                type="number"
                min={0}
                value={ptMonthlyInput}
                onChange={(e) => setPtMonthlyInput(e.target.value)}
              />
            </label>
            <label className="fpm-field">
              <span>Est. income tax (TDS) / year</span>
              <input
                type="number"
                min={0}
                value={taxAnnualInput}
                onChange={(e) => setTaxAnnualInput(e.target.value)}
              />
            </label>
            <label className="fpm-field">
              <span>Other deductions / mo</span>
              <input
                type="number"
                min={0}
                value={otherMonthlyInput}
                onChange={(e) => setOtherMonthlyInput(e.target.value)}
              />
            </label>
            <label className="fpm-field">
              <span>Tax regime label</span>
              <input
                type="text"
                value={taxRegime}
                onChange={(e) => setTaxRegime(e.target.value)}
              />
            </label>
          </div>
          <label className="fpm-toggle">
            <input
              type="checkbox"
              checked={includePf}
              onChange={(e) => setIncludePf(e.target.checked)}
            />
            <span>Include employee PF deduction assumption</span>
          </label>
          <div className="fpm-subcard">
            <span className="fpm-badge fpm-badge-lime">Indicative estimate only</span>
            <strong className="fpm-big-metric">
              {takeHome.calculable
                ? `${fmtMoney(takeHome.estimatedMonthlyTakeHomeMinor, takeHome.currency)} / mo`
                : 'Cannot calculate'}
            </strong>
            <ul className="fp-list fp-muted">
              {takeHome.assumptionsUsed.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <section id="emp-findings">
        <h2>What you should know.</h2>
        <div className="fp-grid">
          {a.findings.map((f) => (
            <FindingCard key={f.id} f={f} />
          ))}
        </div>
      </section>

      <section id="emp-sim" className="fp-tile">
        <h2>What-if exit simulator</h2>
        <p className="fp-muted">
          Explore resigning during probation, inside the bonus clawback window, or before notice completion.
        </p>
        <div className="fpm-form-grid">
          <label className="fpm-field">
            <span>Joining date</span>
            <input
              type="date"
              value={joiningDate}
              onChange={(e) => setJoiningDate(e.target.value)}
            />
          </label>
          <label className="fpm-field">
            <span>Planned resignation date</span>
            <input
              type="date"
              value={resignationDate}
              onChange={(e) => setResignationDate(e.target.value)}
            />
          </label>
        </div>
        <label className="fpm-toggle">
          <input
            type="checkbox"
            checked={servesNotice}
            onChange={(e) => setServesNotice(e.target.checked)}
          />
          <span>Assume I serve the full notice period</span>
        </label>

        <div
          className={`fpm-banner ${
            whatIf.basis === 'uncertain'
              ? 'fpm-banner-lilac'
              : (whatIf.estimatedTotalExitLiabilityMinor ?? 0) > 0
                ? 'fpm-banner-peach'
                : 'fpm-banner-mint'
          }`}
          role="status"
          style={{ marginTop: '1rem' }}
        >
          <strong>{whatIf.verdictTitle}</strong>
          <p style={{ margin: '0.35rem 0 0' }}>{whatIf.explanation}</p>
        </div>

        <dl className="fp-facts">
          <div>
            <dt>Tenure</dt>
            <dd>{whatIf.tenureDays} days (~{whatIf.tenureMonthsApprox} mo)</dd>
          </div>
          <div>
            <dt>In probation?</dt>
            <dd>{whatIf.inProbation === null ? 'Unknown' : whatIf.inProbation ? 'Yes' : 'No'}</dd>
          </div>
          <div>
            <dt>Joining bonus clawback</dt>
            <dd>{fmtMoney(whatIf.estimatedClawbackMinor, whatIf.currency)}</dd>
          </div>
          <div>
            <dt>Notice buyout estimate</dt>
            <dd>{fmtMoney(whatIf.estimatedNoticeBuyoutMinor, whatIf.currency)}</dd>
          </div>
          <div>
            <dt>Bond / training recovery</dt>
            <dd>
              {fmtMoney(
                (whatIf.estimatedBondPenaltyMinor ?? 0) +
                  (whatIf.estimatedTrainingRecoveryMinor ?? 0),
                whatIf.currency
              )}
            </dd>
          </div>
          <div>
            <dt>Total estimated exit liability</dt>
            <dd>{fmtMoney(whatIf.estimatedTotalExitLiabilityMinor, whatIf.currency)}</dd>
          </div>
        </dl>

        {whatIf.uncertainties.length > 0 && (
          <ul className="fp-list fp-muted">
            {whatIf.uncertainties.map((u, idx) => (
              <li key={idx}>{u}</li>
            ))}
          </ul>
        )}
      </section>

      <section className="fp-tile">
        <h2>Compare with a second offer</h2>
        <p className="fp-muted">
          Prioritizes guaranteed annual cash compensation instead of headline CTC.
        </p>
        <div className="fp-actions fpm-no-print">
          <button
            className="fp-btn"
            onClick={() => setOfferB(buildSampleComparisonOfferB())}
          >
            Load sample Offer B (₹7.8L CTC / ₹6.6L fixed)
          </button>
          {offerB && (
            <button className="fp-btn fp-ghost" onClick={() => setOfferB(null)}>
              Clear comparison
            </button>
          )}
        </div>

        <details className="fpm-compare-box fpm-no-print">
          <summary>Or paste another offer letter to analyse live via Gemini</summary>
          <textarea
            rows={5}
            value={compareText}
            onChange={(e) => setCompareText(e.target.value)}
            placeholder="Paste Offer B text here..."
            style={{ marginTop: '0.75rem' }}
          />
          <label className="fpm-toggle">
            <input
              type="checkbox"
              checked={compareConsent}
              onChange={(e) => setCompareConsent(e.target.checked)}
            />
            <span>I consent to sending Offer B text to Google Gemini for comparison.</span>
          </label>
          <button
            className="fp-btn"
            disabled={!compareConsent || compareLoading || compareText.trim().length < 20}
            onClick={() => void runLiveOfferBCompare()}
          >
            {compareLoading ? 'Analysing Offer B…' : 'Analyse & Compare Offer B'}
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
                    <th>Metric</th>
                    <th>{comparison.offerALabel}</th>
                    <th>{comparison.offerBLabel}</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {comparison.rows.map((r) => (
                    <tr key={r.label}>
                      <td>{r.label}</td>
                      <td>{r.offerAValue}</td>
                      <td>{r.offerBValue}</td>
                      <td className="fp-muted">{r.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section id="emp-paper" className="fp-paper">
        <h2>Your employment report</h2>
        <p>{[a.companyName, a.roleTitle].filter(Boolean).join(', ')}</p>
        <h3>Full obligations extracted</h3>
        <dl className="fp-facts">
          <div><dt>Location</dt><dd>{o.workLocationSummary || 'Not specified'}</dd></div>
          <div><dt>Transfer clause</dt><dd>{o.transferClauseSummary || 'Not specified'}</dd></div>
          <div><dt>Working hours</dt><dd>{o.workingHoursSummary || 'Not specified'}</dd></div>
          <div><dt>Leave policy</dt><dd>{o.leaveConditionsSummary || 'Not specified'}</dd></div>
          <div><dt>Non-compete</dt><dd>{o.nonCompeteSummary || 'Not specified'}</dd></div>
          <div><dt>IP assignment</dt><dd>{o.ipAssignmentSummary || 'Not specified'}</dd></div>
          <div><dt>Confidentiality</dt><dd>{o.confidentialitySummary || 'Not specified'}</dd></div>
          <div><dt>Termination</dt><dd>{o.terminationSummary || 'Not specified'}</dd></div>
        </dl>
        <h3>Questions to ask HR</h3>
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
            Analyse another offer
          </button>
        </div>
      </section>
    </div>
  );
}

export function EmploymentModule() {
  const analyzer = useDocumentAnalyzer('employment');
  const [mode, setMode] = useState<'pdf' | 'text'>('pdf');
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const cfg = DOCUMENT_CATEGORY_CONFIGS.employment;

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
              <h1>Know what the offer actually pays.</h1>
              <p className="fp-small">{cfg.tagline}</p>
              <p className="fp-lede">{cfg.description}</p>
              <div className="fp-actions">
                <button className="fp-btn" onClick={() => scrollTo('emp-input')}>
                  Analyse an offer
                </button>
                <button className="fp-btn fp-ghost" onClick={analyzer.onLoadDemo}>
                  {cfg.demoButtonLabel}
                </button>
              </div>
            </section>

            <section id="emp-input" className="fp-input">
              <h2>Upload or paste your offer letter.</h2>
              <div className="fp-tabs">
                <button aria-pressed={mode === 'pdf'} onClick={() => setMode('pdf')}>
                  Upload PDF
                </button>
                <button aria-pressed={mode === 'text'} onClick={() => setMode('text')}>
                  Paste offer terms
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
                    <p>Drag your offer PDF here</p>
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
                    Analyse offer PDF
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
                    Analyse offer terms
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
                ? 'Extracting offer pages'
                : 'Separating guaranteed cash from CTC'}
            </h1>
            <div className="fp-progress" aria-hidden />
            <p>Matching exact clause quotations and checking obligations…</p>
          </section>
        )}

        {analyzer.stage === 'complete' && analyzer.analysis && (
          <EmploymentReport
            a={analyzer.analysis}
            onExport={analyzer.onExport}
            onReset={analyzer.onReset}
          />
        )}

        {analyzer.stage === 'error' && (
          <section className="fp-state" role="alert">
            <h1>We couldn’t finish the offer report.</h1>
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
