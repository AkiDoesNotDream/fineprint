import { useState } from 'react';
import { Upload } from 'lucide-react';
import type { Finding, ModuleProps, Row } from './moduleTypes';
import './modules.css';
import Scene3D, { revealFinding } from '../fineprint-ui/Scene3D';

export interface ModuleConfig {
  title: string; intro: string; uploadLabel: string;
  overview: [id: string, title: string][];
  findingGroups: [id: string, title: string][];
  simulatorTitle: string; compareTitle: string; compareLabel: string;
}

function PdfDrop({ label, onFile }: { label: string; onFile: (f: File) => void }) {
  const [problem, setProblem] = useState('');
  const pick = (f?: File) => {
    if (!f) return;
    const ok = /\.pdf$/i.test(f.name);
    setProblem(ok ? '' : 'Choose a .pdf file.');
    if (ok) onFile(f);
  };
  return (
    <label className="fpx-drop" onDragOver={e => e.preventDefault()}
      onDrop={e => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
      <Upload aria-hidden />
      <strong>{label}</strong>
      <span>Drag a PDF here or select a file</span>
      <input type="file" accept=".pdf,application/pdf" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      {problem && <span role="alert">{problem}</span>}
    </label>
  );
}

function PasteBox({ onSubmit }: { onSubmit: (text: string) => void }) {
  const [text, setText] = useState('');
  return (
    <section>
      <h2>Or paste the text</h2>
      <textarea aria-label="Document text" rows={8} value={text} onChange={e => setText(e.target.value)} />
      <button disabled={!text.trim()} onClick={() => onSubmit(text.trim())}>Analyse text</button>
    </section>
  );
}

export function Rows({ rows }: { rows?: Row[] }) {
  if (!rows?.length) return <p className="fpx-muted">Not supplied by the analysis.</p>;
  return <dl>{rows.map(r => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}</dl>;
}

function Findings({ items }: { items?: Finding[] }) {
  if (!items?.length) return <p className="fpx-muted">No findings supplied. This does not mean there is no risk.</p>;
  return (
    <div className="fpx-grid">
      {items.map((f, i) => (
        <article className="fpx-card" key={i} data-severity={f.severity.toLowerCase()}>
          <small>Severity: {f.severity}</small>
          <h3>{f.title}</h3>
          <p>{f.explanation}</p>
          {f.quote && <details><summary>Read the original clause</summary><blockquote>{f.quote}</blockquote></details>}
          <small>{f.page != null ? `PDF page ${f.page}` : 'No page reference'}. Confidence: {f.confidence ?? 'Not specified'}</small>
        </article>
      ))}
    </div>
  );
}

export function ModuleLayout({ config, ...p }: ModuleProps & { config: ModuleConfig }) {
  const header = (
    <header>
      <h1>{config.title}</h1>
      <p>{config.intro}</p>
      {p.stage === 'idle' && <Scene3D onFile={p.onAnalyzeFile} hint="Click the line, or drop a PDF on the receipt"
        items={[{ label: config.uploadLabel, upload: true }]} />}
      {p.stage === 'complete' && <Scene3D hint="Click a finding to open its clause"
        items={config.findingGroups.flatMap(([id]) => p.findings[id] ?? []).map((f, i) => ({ label: f.title, action: () => revealFinding('.fpx-card', i) }))} />}
    </header>
  );
  if (p.stage === 'extracting' || p.stage === 'analyzing') return (
    <div className="fpx">{header}
      <section role="status"><h2>{p.stage === 'extracting' ? 'Extracting your document' : 'Reading the clauses'}</h2><div className="fpx-progress" /></section>
    </div>
  );
  if (p.stage === 'error') return (
    <div className="fpx">{header}
      <section role="alert"><h2>We couldn’t finish the report.</h2><p>{p.error ?? 'Try adding the document again.'}</p>
        <button onClick={p.onReset}>Try again</button></section>
    </div>
  );
  if (p.stage !== 'complete') return (
    <div className="fpx">{header}
      <p>Your document is read and analysed in this browser. It is not uploaded to a server.</p>
      <PdfDrop label={config.uploadLabel} onFile={p.onAnalyzeFile} />
      <PasteBox onSubmit={p.onAnalyzeText} />
      <button className="fpx-plain" onClick={p.onLoadDemo}>Try a sample</button>
    </div>
  );

  return (
    <div className="fpx">
      {header}
      {config.overview.map(([id, title]) => (
        <section key={id} className={`fpx-${id}`}><h2>{title}</h2><Rows rows={p.sections[id]} /></section>
      ))}
      {config.findingGroups.map(([id, title]) => (
        <section key={id}><h2>{title}</h2><Findings items={p.findings[id]} /></section>
      ))}

      <section>
        <h2>{config.simulatorTitle}</h2>
        <div className="fpx-sim">
          <div>
            {p.fields.map(f => (
              <label key={f.id}>{f.label}
                {f.type === 'select' ? (
                  <select value={f.value} onChange={e => p.onFieldChange(f.id, e.target.value)}>
                    {f.options?.map(o => <option key={o}>{o}</option>)}
                  </select>
                ) : (
                  <input type={f.type} min={f.type === 'number' ? 0 : undefined} value={f.value}
                    onChange={e => p.onFieldChange(f.id, e.target.value)} />
                )}
              </label>
            ))}
          </div>
          <div className="fpx-result" aria-live="polite"><h3>Result</h3><Rows rows={p.results} /></div>
        </div>
      </section>

      <section>
        <h2>{config.compareTitle}</h2>
        <PdfDrop label={config.compareLabel} onFile={p.onCompareFile} />
        {p.compareStatus && <p role="status">{p.compareStatus}</p>}
        {p.comparison && (
          <div className="fpx-scroll"><table>
            <thead><tr><th scope="col">Term</th>{p.comparison.names.map((n, i) => <th scope="col" key={i}>{n}</th>)}</tr></thead>
            <tbody>{p.comparison.rows.map(r => <tr key={r.label}><th scope="row">{r.label}</th>{r.values.map((v, i) => <td key={i}>{v}</td>)}</tr>)}</tbody>
          </table></div>
        )}
      </section>

      <section className="fpx-paper">
        <h2>Report preview</h2>
        {config.overview.map(([id, title]) => <div key={id}><h3>{title}</h3><Rows rows={p.sections[id]} /></div>)}
        {config.findingGroups.map(([id, title]) => (
          <div key={id}><h3>{title}</h3>
            {p.findings[id]?.length
              ? p.findings[id].map((f, i) => (
                <div key={i}><p><strong>{f.title}</strong> ({f.severity}). {f.explanation}</p>
                  {f.quote && <blockquote>{f.quote}{f.page != null && ` (page ${f.page})`}</blockquote>}</div>
              ))
              : <p>None supplied.</p>}
          </div>
        ))}
        <h3>Current scenario</h3><Rows rows={p.results} />
        <p className="fpx-muted">Automated text matching can miss or misread terms. Check the original. This is not legal or financial advice.</p>
        <button onClick={p.onExport}>Download report</button>
        <button className="fpx-plain" onClick={p.onReset}>Analyse another document</button>
      </section>
    </div>
  );
}
