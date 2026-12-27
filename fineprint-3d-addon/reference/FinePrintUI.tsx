import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Upload, FileText, X, Copy, Check, Download, RotateCcw, Ban, Search, LayoutGrid, AlertCircle, CircleSlash, FileBarChart } from 'lucide-react';
import type { AnalyzerStage, SubscriptionAnalysis } from '@/types/subscription';
import { toReportView, type ReportView } from './viewModel';
import './fineprint-ui.css';
import Scene3D, { revealFinding } from './Scene3D';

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

const LOGO = 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20512%20512%22%20width%3D%22512%22%20height%3D%22512%22%20role%3D%22img%22%20aria-label%3D%22FinePrint%22%3E%20%3Cpath%20fill%3D%22%23121413%22%20d%3D%22M96%2068q0-32%2032-32h256q32%200%2032%2032v408l-40-30-40%2030-40-30-40%2030-40-30-40%2030-40-30-40%2030z%22%2F%3E%20%3Cg%20fill%3D%22none%22%20stroke%3D%22%23FFFFFF%22%20stroke-width%3D%2236%22%20stroke-linejoin%3D%22round%22%3E%20%3Cpath%20d%3D%22M160%20270V118h82M160%20192h66%22%2F%3E%20%3Cpath%20d%3D%22M280%20270V118h34a42%2042%200%200%201%200%2084h-34%22%2F%3E%20%3C%2Fg%3E%20%3Cg%20fill%3D%22none%22%20stroke%3D%22%23DFF24F%22%20stroke-width%3D%2224%22%20stroke-linecap%3D%22round%22%3E%20%3Ccircle%20cx%3D%22244%22%20cy%3D%22344%22%20r%3D%2238%22%2F%3E%3Cpath%20d%3D%22M273%20373l33%2033%22%2F%3E%20%3C%2Fg%3E%20%3C%2Fsvg%3E';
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

function InputPanel({ onAnalyzeText, onAnalyzeFile, onLoadDemo }:
  Pick<FinePrintUIProps, 'onAnalyzeText' | 'onAnalyzeFile' | 'onLoadDemo'>) {
  const [mode, setMode] = useState<'pdf' | 'text'>('pdf');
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
  const remove = () => { setFile(null); if (ref.current) ref.current.value = ''; };

  return (
    <section id="analyse" className="fp-input">
      <h2>Let’s read the fine print.</h2>
      <p className="fp-lede">Upload the terms or paste them below. We’ll explain the commitment.</p>
      <div className="fp-tabs">
        <button aria-pressed={mode === 'pdf'} onClick={() => setMode('pdf')}>Upload PDF</button>
        <button aria-pressed={mode === 'text'} onClick={() => setMode('text')}>Paste subscription terms</button>
      </div>
      <p className="fp-privacy">Your document is read and analysed in this browser. It is not uploaded to a server.</p>
      {mode === 'pdf' ? (
        <>
          <div className="fp-drop"
            onDragOver={e => e.preventDefault()}
            onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
            <Upload size={32} aria-hidden />
            <p>Drag your PDF here</p>
            <button className="fp-btn fp-ghost" onClick={() => ref.current?.click()}>Select file</button>
            <small>Accepted format: PDF</small>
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

/* Pointer-driven 3D tilt. Mouse and pen only; off when reduced motion is requested. */
function useTilt() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let card: HTMLElement | null = null;
    const reset = () => { if (card) card.style.transform = ''; card = null; };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const next = (e.target as Element).closest<HTMLElement>('.fp-tile, .fp-hero, .fp-finding');
      if (next !== card) reset();
      card = next;
      if (!card) return;
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      card.style.transform = `perspective(1100px) rotateX(${-y * 5}deg) rotateY(${x * 5}deg) translateY(-4px)`;
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', reset);
    return () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', reset); reset(); };
  }, []);
  return root;
}

function Magnifier() {
  const start = useRef<{ x: number; y: number } | null>(null);
  const drop = (e: ReactPointerEvent<SVGSVGElement>) => {
    start.current = null;
    e.currentTarget.style.translate = '';
    e.currentTarget.style.rotate = '';
  };
  return (
    <svg className="fp-glass" viewBox="0 0 320 340" aria-hidden
      onPointerDown={e => { start.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={e => {
        if (!start.current) return;
        const dx = e.clientX - start.current.x;
        e.currentTarget.style.translate = `${dx}px ${e.clientY - start.current.y}px`;
        e.currentTarget.style.rotate = `${Math.max(-25, Math.min(25, dx / 10))}deg`;
      }}
      onPointerUp={drop} onPointerCancel={drop}>
      <defs>
        <linearGradient id="fp-rim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6B716E" /><stop offset=".35" stopColor="#121413" />
          <stop offset=".75" stopColor="#2B2F2D" /><stop offset="1" stopColor="#050505" />
        </linearGradient>
        <radialGradient id="fp-lens" cx=".35" cy=".3" r=".8">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity=".95" />
          <stop offset=".55" stopColor="#E4DDF8" stopOpacity=".7" />
          <stop offset="1" stopColor="#B5A8FB" stopOpacity=".85" />
        </radialGradient>
        <linearGradient id="fp-grip" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#DDD6FF" /><stop offset=".45" stopColor="#B5A8FB" /><stop offset="1" stopColor="#6253B5" />
        </linearGradient>
      </defs>
      <ellipse cx="170" cy="318" rx="105" ry="13" fill="#121413" opacity=".14" />
      <path d="M230 231l44 47" stroke="url(#fp-grip)" strokeWidth="46" strokeLinecap="round" />
      <path d="M200 200l22 23" stroke="url(#fp-rim)" strokeWidth="34" />
      <circle cx="140" cy="136" r="102" fill="url(#fp-lens)" />
      <circle cx="140" cy="136" r="104" fill="none" stroke="url(#fp-rim)" strokeWidth="28" />
      <circle cx="140" cy="136" r="91" fill="none" stroke="#FFFFFF" strokeOpacity=".7" strokeWidth="3" />
      <path d="M78 122a64 64 0 0 1 56-56" fill="none" stroke="#FFFFFF" strokeWidth="14" strokeLinecap="round" />
    </svg>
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
      <Magnifier />
      <h1>{stage === 'extracting' ? 'Extracting your terms' : 'Reading between the lines'}</h1>
      <div className="fp-progress" aria-hidden />
      <p>{steps[i % steps.length]}…</p>
    </section>
  );
}

function Report({ v, onExport, onReset }: { v: ReportView; onExport: () => void; onReset: () => void }) {
  const [copied, setCopied] = useState('');
  const s = v.summary ?? {};
  const c = v.cancellation ?? {};
  const findings = v.findings ?? [];
  const projections = v.projections ?? [];
  const longest = [...projections].sort((x, y) => y.months - x.months)[0];
  const max = Math.max(0, ...projections.map(p => p.total ?? 0));
  const parts = longest?.breakdown ?? [];
  const m = (n?: number) => money(n, v.currency);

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
            <div className="fp-hub"><b>{m(longest?.total)}</b><span>{longest ? `over ${longest.months} months` : 'total'}</span></div>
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
            <button onClick={() => scrollTo('fp-cancel')}><Ban />Cancel</button>
            <button onClick={() => scrollTo('fp-findings')}><Search />Findings</button>
            <button onClick={copy} disabled={!v.questions?.length}><Copy />Questions</button>
            <button onClick={onExport}><Download />Export</button>
          </div>
        </div>

        <div className="fp-tile fp-span4">
          <h2>Commitment</h2>
          <div className="fp-chart">
            {projections.map(p => (
              <div key={p.months}>
                <i className={p === longest ? 'fp-solid' : ''} style={{ height: max > 0 ? `${3 + ((p.total ?? 0) / max) * 8}rem` : '3rem' }}>{m(p.total)}</i>
                <span>{p.months} mo</span>
              </div>
            ))}
          </div>
          {!projections.length && <p>No cost projection was supplied.</p>}
          <details>
            <summary>Breakdown and assumptions</summary>
            {projections.map(p => (
              <div key={p.months}>
                <h3>{p.months} months</h3>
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
          <button className="fp-btn" onClick={() => scrollTo('fp-cancel')}>See checklist</button>
        </div>
      </div>

      <section id="fp-findings">
        <h2>What you should know.</h2>
        {!findings.length && <p>The analysis supplied no findings. This does not mean the terms are risk-free.</p>}
        {findings.length > 0 && <Scene3D hint="Click a finding to open its original clause"
          items={findings.map((f, i) => ({ label: f.title, action: () => revealFinding('.fp-finding', i) }))} />}
        <div className="fp-grid">{findings.map((f, i) => <FindingCard key={i} f={f} />)}</div>
      </section>

      <section id="fp-cancel" className="fp-tile">
        <h2>Before you cancel.</h2>
        <Facts rows={cancelRows} />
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
        <p className="fp-muted">Automated text matching can miss or misread terms. Check the original. This is not legal or financial advice.</p>
        <p>{[v.provider, v.plan].filter(Boolean).join(', ') || 'Unnamed subscription'}</p>
        <h3>Subscription overview and financial commitment</h3>
        <Facts rows={[...overview, ...projections.map(p => [`${p.months}-month total`, m(p.total)] as [string, string])]} />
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
  const root = useTilt();
  const idle = stage === 'idle';
  const done = stage === 'complete' && !!analysis;
  return (
    <div className="fp" ref={root}>
      <nav className="fp-nav">
        <button className="fp-logo" onClick={onReset}><img src={LOGO} alt="" width={48} height={48} />FinePrint</button>
        {done && (
          <div className="fp-pills">
            {([['fp-top', 'Overview', LayoutGrid], ['fp-findings', 'Findings', AlertCircle], ['fp-cancel', 'Cancellation', CircleSlash], ['fp-paper', 'Report', FileBarChart]] as const).map(([id, label, Icon]) =>
              <button key={id} onClick={() => scrollTo(id)}><Icon size={16} />{label}</button>)}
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
              <Scene3D fallback={<Magnifier />} onFile={props.onAnalyzeFile} hint="Click a line, or drop a PDF on the receipt"
                items={[{ label: 'Upload a PDF', upload: true }, { label: 'Paste your terms', action: () => scrollTo('analyse') }, { label: 'Try a sample', action: props.onLoadDemo }]} />
              <h1>Know what you’re signing up for.</h1>
              <p className="fp-small">Understand before you commit.</p>
              <p className="fp-sub">Subscription terms are complicated.<br />Understanding them shouldn’t be.</p>
              <p className="fp-lede">FinePrint reveals the charges, renewal conditions and cancellation rules hidden in subscription terms.</p>
              <div className="fp-actions">
                <button className="fp-btn" onClick={() => scrollTo('analyse')}>Analyse a subscription</button>
                <button className="fp-btn fp-ghost" onClick={props.onLoadDemo}>Try a sample</button>
              </div>
            </section>
            <InputPanel {...props} />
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
              <p>Your PDF or pasted text is read and analysed on your own device. It is not uploaded to a server or saved, and it is gone when you close the page.</p>
            </section>
          </>
        )}
        {(stage === 'extracting' || stage === 'analyzing') && <Loading stage={stage} />}
        {stage === 'complete' && analysis && <Report v={toReportView(analysis)} onExport={onExport} onReset={onReset} />}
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
