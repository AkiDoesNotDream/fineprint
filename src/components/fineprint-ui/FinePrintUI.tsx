import { useEffect, useRef, useState } from 'react';
import { Upload, FileText, X, Copy, Check, Download, RotateCcw, Ban, Search, LayoutGrid, AlertCircle, CircleSlash, FileBarChart } from 'lucide-react';
import { CancellationSimulator } from '@/components/app-shell/CancellationSimulator';
import type { AnalyzerStage, SubscriptionAnalysis } from '@/types/subscription';
import { toReportView, type ReportView } from './viewModel';
import Scene3D, { revealFinding } from './Scene3D';
import './fineprint-ui.css';

export interface FinePrintUIProps {
  stage: AnalyzerStage;
  analysis: SubscriptionAnalysis | null;
  error: string | null;
  onAnalyzeText: (text: string) => void;
  onAnalyzeFile: (file: File) => void;
  onLoadDemo: () => void;
  onReset: () => void;
  onExport: () => void;
}

const UNKNOWN = 'Not specified';

function money(n: number | undefined, currency?: string) {
  if (typeof n !== 'number') return UNKNOWN;
  try {
    if (currency) return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(n);
  } catch { /* invalid currency code: fall through */ }
  return `${n.toFixed(2)} ${currency ?? ''}`.trim();
}

const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

function Facts({ rows }: { rows: [string, string | undefined][] }) {
  return (
    <dl className="fp-facts">
      {rows.map(([k, v]) => (
        <div key={k}><dt>{k}</dt><dd>{v || UNKNOWN}</dd></div>
      ))}
    </dl>
  );
}

function List({ items, empty }: { items?: string[]; empty: string }) {
  return items?.length
    ? <ul className="fp-list">{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
    : <p className="fp-muted">{empty}</p>;
}

function Ribbons({ from, to }: { from: number; to: number }) {
  const n = 36;
  const y = (i: number, count: number) => count === 1 ? 70 + (i / n) * 160 : ((i + 0.5) / n) * 300;
  return (
    <svg className="fp-ribbons" viewBox="0 0 100 300" preserveAspectRatio="none" aria-hidden>
      {Array.from({ length: n }, (_, i) =>
        <path key={i} d={`M0 ${y(i, from)}C50 ${y(i, from)} 50 ${y(i, to)} 100 ${y(i, to)}`} />)}
    </svg>
  );
}

function FindingCard({ f }: { f: NonNullable<ReportView['findings']>[number] }) {
  return (
    <article className="fp-finding" data-severity={f.severity.toLowerCase()}>
      <span className="fp-tag">Severity: {f.severity}</span>
      <h3>{f.title}</h3>
      <p>{f.explanation}</p>
      {f.whyItMatters && <p><strong>Why it matters. </strong>{f.whyItMatters}</p>}
      {f.quote ? (
        <details>
          <summary>Read the original clause</summary>
          <blockquote>{f.quote}</blockquote>
        </details>
      ) : <p className="fp-muted">No source quotation supplied.</p>}
      <p className="fp-meta">
        <span>{f.page != null ? `PDF page ${f.page}` : 'No page reference'}</span>
        <span>Confidence: {f.confidence ?? UNKNOWN}</span>
      </p>
    </article>
  );
}

function InputPanel({ onAnalyzeText, onAnalyzeFile, onLoadDemo, mode, onModeChange }:
  Pick<FinePrintUIProps, 'onAnalyzeText' | 'onAnalyzeFile' | 'onLoadDemo'> & {
    mode: 'pdf' | 'text';
    onModeChange: (m: 'pdf' | 'text') => void;
  }) {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const ref = useRef<HTMLInputElement>(null);

  const pick = (f?: File) => {
    if (!f) return;
    const ok = f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
    setFile(ok ? f : null);
    setProblem(ok ? '' : 'That file is not a PDF. Choose a .pdf file.');
  };
  const remove = () => { setFile(null); setProblem(''); if (ref.current) ref.current.value = ''; };

  return (
    <section id="analyse" className="fp-input">
      <h2>Let’s read the fine print.</h2>
      <p className="fp-lede">Upload the terms or paste them below. We’ll explain the commitment.</p>
      <div className="fp-tabs">
        <button aria-pressed={mode === 'pdf'} onClick={() => onModeChange('pdf')}>Upload PDF</button>
        <button aria-pressed={mode === 'text'} onClick={() => onModeChange('text')}>Paste subscription terms</button>
      </div>
      <p className="fp-privacy">Your document is analysed to generate this report. Review how your information is processed before continuing.</p>
      {mode === 'pdf' ? (
        <>
          <div className="fp-drop"
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
            <Upload size={32} aria-hidden />
            <p>Drag your PDF here</p>
            <button className="fp-btn fp-ghost" onClick={() => ref.current?.click()}>Select file</button>
            <small>Accepted format: PDF (up to 10 MB)</small>
            <input ref={ref} type="file" accept=".pdf,application/pdf" hidden
              onChange={e => pick(e.target.files?.[0])} />
          </div>
          {problem && <p role="alert">{problem}</p>}
          {file && (
            <div className="fp-file">
              <FileText aria-hidden /><span>{file.name}</span>
              <button onClick={remove} aria-label="Remove file"><X /></button>
            </div>
          )}
          <button className="fp-btn" disabled={!file} onClick={() => file && onAnalyzeFile(file)}>Analyse PDF</button>
        </>
      ) : (
        <>
          <label className="fp-sr" htmlFor="fp-text">Subscription terms</label>
          <textarea id="fp-text" rows={11} value={text} onChange={e => setText(e.target.value)}
            placeholder="Paste the full terms here" />
          <p className="fp-muted">{text.length.toLocaleString()} characters</p>
          <button className="fp-btn" disabled={!text.trim()} onClick={() => onAnalyzeText(text.trim())}>Analyse terms</button>
        </>
      )}
      <button className="fp-link" onClick={onLoadDemo}>Try a sample subscription</button>
    </section>
  );
}

function Loading({ stage }: { stage: AnalyzerStage }) {
  const steps = stage === 'extracting'
    ? ['Opening your document', 'Extracting the text']
    : ['Reading the billing terms', 'Checking renewal conditions', 'Looking for cancellation rules', 'Preparing your report'];
  const [i, setI] = useState(0);
  useEffect(() => {
    setI(0);
    const t = setInterval(() => setI(n => n + 1), 2400);
    return () => clearInterval(t);
  }, [stage]);
  return (
    <section className="fp-state" role="status">
      <h1>{stage === 'extracting' ? 'Extracting your terms' : 'Reading between the lines'}</h1>
      <div className="fp-progress" aria-hidden />
      <p>{steps[i % steps.length]}…</p>
    </section>
  );
}

function Report({
  v,
  analysis,
  onExport,
  onReset,
  onJump,
}: {
  v: ReportView;
  analysis: SubscriptionAnalysis;
  onExport: () => void;
  onReset: () => void;
  onJump: (id: string) => void;
}) {
  const [copied, setCopied] = useState('');
  const s = v.summary ?? {};
  const c = v.cancellation ?? {};
  const findings = v.findings ?? [];
  const projections = v.projections ?? [];
  const longest = [...projections].sort((x, y) => y.months - x.months)[0];
  const max = Math.max(0, ...projections.map(p => p.total ?? 0));
  const parts = longest?.breakdown ?? [];
  const m = (n?: number) => money(n, v.currency);
  const unitLabel = analysis.recurringPrice?.intervalDays
    ? `${longest?.months} periods`
    : `${longest?.months} months`;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText((v.questions ?? []).join('\n'));
      setCopied('Questions copied');
    } catch {
      setCopied('Copy failed. Select the questions in the report below.');
    }
  };

  const overview: [string, string | undefined][] = [
    ['Trial period', s.trialPeriod],
    ['Introductory amount', m(s.introductoryAmount)],
    ['Regular recurring price', m(s.recurringPrice)],
    ['Billing frequency', s.billingFrequency],
    ['Automatic renewal', s.autoRenewal],
    ['First payment', s.firstPayment],
  ];
  const cancelRows: [string, string | undefined][] = [
    ['Cancellation method', c.method],
    ['Required notice', c.noticePeriod],
    ['Deadline or trigger', c.deadline],
    ['Automatic renewal', c.autoRenewal],
    ['Refunds', c.refunds],
    ['Access after cancellation', c.accessAfter],
  ];

  return (
    <div className="fp-report">
      <header id="fp-top" className="fp-head">
        <div>
          <h1>Overview</h1>
          <p>{[v.provider, v.plan, v.currency, v.status ?? 'Complete'].map(x => x || UNKNOWN).join(', ')}</p>
        </div>
      </header>

      <div className="fp-board">
        <div className="fp-tile fp-span8">
          <h2>Money flow</h2>
          <div className="fp-sankey">
            <div className="fp-col">
              {([['Trial period', s.trialPeriod || UNKNOWN], ['Introductory amount', m(s.introductoryAmount)], ['Regular price', m(s.recurringPrice)]]).map(([k, x]) =>
                <div className="fp-node" key={k}><span>{k}</span><b>{x}</b></div>)}
            </div>
            <Ribbons from={3} to={1} />
            <div className="fp-hub"><b>{m(longest?.total)}</b><span>{longest ? `over ${unitLabel}` : 'total'}</span></div>
            <Ribbons from={1} to={parts.length || 1} />
            <div className="fp-col">
              {parts.map((p, i) => <div className={`fp-node fp-c${i % 3}`} key={i}><span>{p.label}</span><b>{m(p.amount)}</b></div>)}
              {!parts.length && <div className="fp-node">No breakdown supplied</div>}
            </div>
          </div>
        </div>

        <div className="fp-tile fp-span4 fp-card">
          <span>Regular price</span>
          <b className="fp-big">{m(s.recurringPrice)}</b>
          <span>{s.billingFrequency || 'Frequency not specified'}</span>
          <svg viewBox="0 0 300 150" aria-hidden>
            <path d="M125 150C125 70 110 35 70 35a32 32 0 1 0 25 52" stroke="#B5A8FB" />
            <path d="M150 150V55a24 24 0 1 1 30 22" stroke="#72E494" />
            <path d="M175 150C175 80 195 50 235 50a34 34 0 1 1-30 50" stroke="#121413" />
          </svg>
          <div className="fp-dock">
            <button onClick={() => onJump('fp-cancel')}><Ban />Cancel</button>
            <button onClick={() => onJump('fp-findings')}><Search />Findings</button>
            <button onClick={copy} disabled={!v.questions?.length}>
              {copied === 'Questions copied' ? <Check /> : <Copy />}
              {copied === 'Questions copied' ? 'Copied' : 'Questions'}
            </button>
            <button onClick={onExport}><Download />Export</button>
          </div>
        </div>

        <div className="fp-tile fp-span4">
          <h2>Commitment</h2>
          <div className="fp-chart">
            {projections.map(p => (
              <div key={p.months}>
                <i className={p === longest ? 'fp-solid' : ''} style={{ height: max > 0 ? `${3 + ((p.total ?? 0) / max) * 8}rem` : '3rem' }}>{m(p.total)}</i>
                <span>{p.months} {analysis.recurringPrice?.intervalDays ? 'pd' : 'mo'}</span>
              </div>
            ))}
          </div>
          {!projections.length && <p>No cost projection was supplied.</p>}
          <details>
            <summary>Breakdown and assumptions</summary>
            {projections.map(p => (
              <div key={p.months}>
                <h3>{p.months} {analysis.recurringPrice?.intervalDays ? (p.months === 1 ? 'period' : 'periods') : (p.months === 1 ? 'month' : 'months')}</h3>
                {p.breakdown?.map((b, i) => <p className="fp-line" key={i}><span>{b.label}</span><span>{m(b.amount)}</span></p>)}
                <List items={p.assumptions} empty="No assumptions supplied." />
              </div>
            ))}
          </details>
        </div>

        <div className="fp-tile fp-span4">
          <h2>Watch for</h2>
          <div className="fp-vaults">
            {([['Automatic renewal', s.autoRenewal], ['First payment', s.firstPayment], ['Notice period', c.noticePeriod], ['Refunds', c.refunds]] as const).map(([k, x], i) =>
              <div className={`fp-v${i}`} key={k}><span>{k}</span><b>{x || UNKNOWN}</b></div>)}
          </div>
        </div>

        <div className="fp-tile fp-span4">
          <h2>Before you cancel</h2>
          <b className="fp-next">{c.method || UNKNOWN}</b>
          <p>{c.deadline || 'No deadline or trigger specified'}</p>
          <button className="fp-btn" onClick={() => onJump('fp-cancel')}>See checklist</button>
        </div>
      </div>

      <section id="fp-findings">
        <h2>What you should know.</h2>
        {!findings.length && <p>The analysis supplied no findings. This does not mean the terms are risk-free.</p>}
        {findings.length > 0 && (
          <Scene3D
            hint="Click a finding to open its original clause"
            items={findings.map((f, i) => ({
              label: f.title,
              action: () => revealFinding('.fp-finding', i),
            }))}
          />
        )}
        <div className="fp-grid">{findings.map((f, i) => <FindingCard key={i} f={f} />)}</div>
      </section>

      <section id="fp-cancel" className="fp-tile">
        <h2>Before you cancel.</h2>
        <Facts rows={cancelRows} />
        <CancellationSimulator analysis={analysis} />
        <h3>Checklist</h3>
        {c.checklist?.length
          ? <ol className="fp-steps">{c.checklist.map((t, i) => <li key={i}>{t}</li>)}</ol>
          : <p className="fp-muted">No checklist supplied.</p>}
        <h3>Missing information</h3>
        <List items={c.missing} empty="None listed by the analysis." />
        <button className="fp-btn fp-ghost" disabled={!v.questions?.length} onClick={copy}>
          {copied === 'Questions copied' ? <Check size={18} /> : <Copy size={18} />} Copy cancellation questions
        </button>
        <p role="status">{copied}</p>
      </section>

      <section id="fp-paper" className="fp-paper">
        <h2>Your report</h2>
        <p>{[v.provider, v.plan].filter(Boolean).join(', ') || 'Unnamed subscription'}</p>
        <h3>Subscription overview and financial commitment</h3>
        <Facts rows={[...overview, ...projections.map(p => [`${p.months}-${analysis.recurringPrice?.intervalDays ? 'period' : 'month'} total`, m(p.total)] as [string, string])]} />
        <h3>Important findings and clause evidence</h3>
        {!findings.length && <p>None supplied.</p>}
        {findings.map((f, i) => (
          <div key={i}>
            <p><strong>{f.title}</strong> ({f.severity}). {f.explanation}</p>
            {f.quote && <blockquote>{f.quote}{f.page != null && <cite>PDF page {f.page}</cite>}</blockquote>}
          </div>
        ))}
        <h3>Cancellation requirements</h3><Facts rows={cancelRows} />
        <h3>Questions to clarify</h3><List items={v.questions} empty="None supplied." />
        <h3>Assumptions and unknowns</h3>
        <List items={[...new Set([...projections.flatMap(p => p.assumptions ?? []), ...(v.unknowns ?? []), ...(c.missing ?? [])])]} empty="None supplied." />
        <div className="fp-actions">
          <button className="fp-btn" onClick={onExport}><Download size={18} /> Export report</button>
          <button className="fp-btn fp-ghost" onClick={onReset}>Analyse another</button>
        </div>
      </section>
    </div>
  );
}

export default function FinePrintUI(props: FinePrintUIProps) {
  const { stage, analysis, error, onReset, onExport } = props;
  const idle = stage === 'idle';
  const done = stage === 'complete' && !!analysis;
  const [activePill, setActivePill] = useState('fp-top');
  const [inputMode, setInputMode] = useState<'pdf' | 'text'>('pdf');

  useEffect(() => {
    if (done) setActivePill('fp-top');
  }, [done]);

  const jumpTo = (id: string) => {
    setActivePill(id);
    scrollTo(id);
  };

  const openPasteTerms = () => {
    setInputMode('text');
    scrollTo('analyse');
    requestAnimationFrame(() => {
      document.getElementById('fp-text')?.focus({ preventScroll: true });
    });
  };

  return (
    <div className="fp">
      <nav className="fp-nav">
        <button className="fp-logo" onClick={onReset}><i aria-hidden>f</i>FinePrint</button>
        {done && (
          <div className="fp-pills">
            {([['fp-top', 'Overview', LayoutGrid], ['fp-findings', 'Findings', AlertCircle], ['fp-cancel', 'Cancellation', CircleSlash], ['fp-paper', 'Report', FileBarChart]] as const).map(([id, label, Icon]) =>
              <button key={id} className={activePill === id ? 'fps-pill-active' : 'fps-pill-inactive'} onClick={() => jumpTo(id)}><Icon size={16} />{label}</button>)}
          </div>
        )}
        {idle && (
          <div className="fp-navlinks">
            <button onClick={() => scrollTo('how')}>How it works</button>
            <button onClick={() => scrollTo('features')}>Features</button>
            <button onClick={() => scrollTo('privacy')}>Privacy</button>
          </div>
        )}
        <button className="fp-btn" onClick={() => idle ? scrollTo('analyse') : onReset()}>{done ? 'New analysis' : 'Analyse a subscription'}</button>
      </nav>
      <main>
        {idle && (
          <>
            <section className="fp-hero">
              <Scene3D
                onFile={props.onAnalyzeFile}
                hint="Click a line, or drop a PDF on the receipt"
                items={[
                  { label: 'Upload a PDF', upload: true },
                  { label: 'Paste your terms', action: openPasteTerms },
                  { label: 'Try a sample', action: props.onLoadDemo },
                ]}
              />
              <h1>Know what you’re signing up for.</h1>
              <p className="fp-small">Understand before you commit.</p>
              <p className="fp-sub">Subscription terms are complicated.<br />Understanding them shouldn’t be.</p>
              <p className="fp-lede">FinePrint reveals the charges, renewal conditions and cancellation rules hidden in subscription terms.</p>
              <div className="fp-actions">
                <button className="fp-btn" onClick={() => scrollTo('analyse')}>Analyse a subscription</button>
                <button className="fp-btn fp-ghost" onClick={props.onLoadDemo}>Try a sample</button>
              </div>
            </section>
            <InputPanel {...props} mode={inputMode} onModeChange={setInputMode} />
            <section id="how" className="fp-band">
              <h2>How it works</h2>
              <ol className="fp-steps">
                <li>Add a PDF or paste the terms.</li>
                <li>FinePrint analyses the charges and conditions.</li>
                <li>Check each finding against its source clause.</li>
              </ol>
            </section>
            <section id="features" className="fp-band">
              <h2>Features</h2>
              <Facts rows={[
                ['Charges', 'Trials, introductory prices, recurring payments and fees.'],
                ['Commitments', 'Renewals, refunds and cancellation rules.'],
                ['Evidence', 'Findings shown beside the wording they came from.'],
              ]} />
            </section>
            <section id="privacy" className="fp-band">
              <h2>Privacy</h2>
              <p>Your document is analysed to generate your report. Review how your information is processed before you continue.</p>
            </section>
          </>
        )}
        {(stage === 'extracting' || stage === 'analyzing') && <Loading stage={stage} />}
        {stage === 'complete' && analysis && <Report v={toReportView(analysis)} analysis={analysis} onExport={onExport} onReset={onReset} onJump={jumpTo} />}
        {(stage === 'error' || (stage === 'complete' && !analysis)) && (
          <section className="fp-state" role="alert">
            <h1>We couldn’t finish the report.</h1>
            <p>{error || 'No analysis was returned. Try adding your terms again.'}</p>
            <button className="fp-btn" onClick={onReset}><RotateCcw size={18} /> Try again</button>
          </section>
        )}
      </main>
    </div>
  );
}
