import type { SubscriptionAnalysis } from '../types/subscription';
import { formatIntervalLabel, formatMinorCurrency } from './formatters';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeFileSlug(analysis: SubscriptionAnalysis): string {
  const base = [analysis.providerName, analysis.planName]
    .filter(Boolean)
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return base || 'subscription';
}

function triggerDownload(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Generates a self-contained printable HTML report strictly using the two-colour
 * FinePrint palette: Warm cream (#F4EAD2) and Espresso brown (#3C1B07).
 */
export function generatePrintableHtmlReport(analysis: SubscriptionAnalysis): string {
  const isDemo = analysis.analysisSource === 'demo';
  const title = [analysis.providerName, analysis.planName]
    .filter(Boolean)
    .join(' — ') || 'Subscription Terms Analysis';

  const recurringText = analysis.recurringPrice
    ? `${formatMinorCurrency(analysis.recurringPrice.amountMinor, analysis.recurringPrice.currency)} / ${formatIntervalLabel(analysis.recurringPrice.interval)}`
    : 'Not specified in the provided terms.';

  const trialText = analysis.trial
    ? `${analysis.trial.durationDays ?? 'Unspecified duration'} day${analysis.trial.durationDays === 1 ? '' : 's'} — ${formatMinorCurrency(analysis.trial.priceMinor ?? 0, analysis.currency)}`
    : 'None stated';

  const autoRenewText =
    analysis.autoRenewal === true
      ? 'Yes (renews automatically)'
      : analysis.autoRenewal === false
        ? 'No (does not renew automatically)'
        : 'Not specified in the provided terms.';

  const projectionRows = analysis.projections
    .map((p) => {
      const total =
        p.totalMinor !== null
          ? formatMinorCurrency(p.totalMinor, p.currency)
          : 'Cannot calculate';
      const breakdownHtml = p.breakdown
        .map((line) => `<li>${escapeHtml(line)}</li>`)
        .join('');
      const uncertaintiesHtml =
        p.uncertainties && p.uncertainties.length > 0
          ? `<div class="subnote"><strong>Uncertainties:</strong> ${p.uncertainties.map(escapeHtml).join(' ')}</div>`
          : '';
      return `
        <tr>
          <td class="col-period">${p.months} month${p.months > 1 ? 's' : ''}</td>
          <td class="col-total">${escapeHtml(total)}</td>
          <td>
            <ul class="compact-list">${breakdownHtml}</ul>
            ${uncertaintiesHtml}
          </td>
        </tr>
      `;
    })
    .join('');

  const findingsHtml =
    analysis.findings.length > 0
      ? analysis.findings
          .map((f) => {
            const evHtml = f.evidence
              .map(
                (ev) => `
                  <blockquote>
                    “${escapeHtml(ev.quote)}”
                    <cite>
                      ${ev.pageNumber ? `Page ${ev.pageNumber}` : 'Source text'}${ev.section ? ` · ${escapeHtml(ev.section)}` : ''}${ev.verified === true ? ' · Verified exact quote' : ''}
                    </cite>
                  </blockquote>
                `
              )
              .join('');
            return `
              <article class="finding">
                <div class="finding-head">
                  <span class="tag">${escapeHtml(f.category)}</span>
                  <span class="tag tag-strong">Severity: ${escapeHtml(f.severity)}</span>
                  <span class="tag">Confidence: ${escapeHtml(f.confidence)}</span>
                </div>
                <h3>${escapeHtml(f.title)}</h3>
                <p>${escapeHtml(f.explanation)}</p>
                <p class="why"><strong>Why it matters:</strong> ${escapeHtml(f.whyItMatters)}</p>
                ${evHtml}
              </article>
            `;
          })
          .join('')
      : '<p>No verified findings with matched quotations were returned.</p>';

  const checklistHtml = analysis.cancellation?.checklist?.length
    ? analysis.cancellation.checklist
        .map(
          (item) => `
            <li class="check-item">
              <span class="checkbox">[ ]</span>
              <div>
                <strong>${escapeHtml(item.step)}</strong>
                <span class="tag tag-inline">${escapeHtml(item.basis)}</span>
                <div class="detail">${escapeHtml(item.detail)}</div>
              </div>
            </li>
          `
        )
        .join('')
    : '<li>Review the cancellation terms manually before subscribing.</li>';

  const missingHtml = analysis.missingInformation.length
    ? `<ul>${analysis.missingInformation.map((m) => `<li>${escapeHtml(m)}</li>`).join('')}</ul>`
    : '<p>No major missing fields flagged.</p>';

  const assumptionsHtml = analysis.assumptions.length
    ? `<ul>${analysis.assumptions.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>`
    : '<p>None recorded.</p>';

  const questionsHtml =
    analysis.questionsToAsk && analysis.questionsToAsk.length > 0
      ? `<ul>${analysis.questionsToAsk.map((q) => `<li>${escapeHtml(q)}</li>`).join('')}</ul>`
      : '';

  const unverifiedHtml =
    analysis.unverifiedFindings && analysis.unverifiedFindings.length > 0
      ? `
        <section>
          <h2>Excluded Unverified Observations</h2>
          <p class="muted">These items were excluded from verified findings because their quotations could not be matched verbatim in the source document.</p>
          <ul>
            ${analysis.unverifiedFindings.map((u) => `<li><strong>${escapeHtml(u.title)}</strong>: ${escapeHtml(u.explanation)}</li>`).join('')}
          </ul>
        </section>
      `
      : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>FinePrint Report — ${escapeHtml(title)}</title>
  <style>
    :root {
      --cream: #F4EAD2;
      --espresso: #3C1B07;
      --ink-muted: rgba(60, 27, 7, 0.72);
      --line: rgba(60, 27, 7, 0.22);
      --surface: rgba(60, 27, 7, 0.05);
      --surface-strong: rgba(60, 27, 7, 0.1);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 40px 24px;
      background: var(--cream);
      color: var(--espresso);
      font-family: Georgia, "Times New Roman", serif;
      line-height: 1.55;
    }
    main {
      max-width: 820px;
      margin: 0 auto;
    }
    header {
      border-bottom: 2px solid var(--espresso);
      padding-bottom: 18px;
      margin-bottom: 24px;
    }
    .brand {
      font-size: 13px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      font-family: system-ui, -apple-system, sans-serif;
      font-weight: 700;
    }
    h1 { font-size: 30px; margin: 6px 0 6px; line-height: 1.2; }
    h2 {
      font-size: 20px;
      margin: 30px 0 12px;
      padding-bottom: 6px;
      border-bottom: 1px solid var(--line);
    }
    h3 { font-size: 16px; margin: 8px 0 6px; }
    p { margin: 6px 0; }
    .muted { color: var(--ink-muted); font-size: 14px; }
    .banner {
      border: 1px solid var(--espresso);
      background: var(--surface-strong);
      padding: 12px 16px;
      margin: 16px 0 24px;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 13px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .card {
      border: 1px solid var(--line);
      background: var(--surface);
      padding: 12px 14px;
    }
    .card-label {
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--ink-muted);
    }
    .card-value {
      font-size: 17px;
      font-weight: 700;
      margin-top: 4px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 10px;
      font-size: 14px;
    }
    th, td {
      border: 1px solid var(--line);
      padding: 10px 12px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: var(--surface-strong);
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }
    .col-period { width: 110px; font-weight: 700; white-space: nowrap; }
    .col-total { width: 140px; font-weight: 700; white-space: nowrap; }
    .compact-list { margin: 0; padding-left: 18px; }
    .subnote { margin-top: 6px; font-size: 12px; color: var(--ink-muted); }
    .finding {
      border: 1px solid var(--line);
      padding: 14px 16px;
      margin-bottom: 12px;
      background: var(--surface);
      break-inside: avoid;
    }
    .finding-head { display: flex; flex-wrap: wrap; gap: 6px; }
    .tag {
      display: inline-block;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      border: 1px solid var(--line);
      padding: 2px 7px;
    }
    .tag-strong { background: var(--espresso); color: var(--cream); border-color: var(--espresso); }
    .tag-inline { margin-left: 6px; }
    .why { font-size: 14px; color: var(--ink-muted); }
    blockquote {
      margin: 10px 0 0;
      padding: 8px 12px;
      border-left: 3px solid var(--espresso);
      background: var(--cream);
      font-size: 14px;
    }
    cite {
      display: block;
      margin-top: 4px;
      font-style: normal;
      font-family: system-ui, -apple-system, sans-serif;
      font-size: 11px;
      color: var(--ink-muted);
    }
    .checklist { list-style: none; padding: 0; margin: 0; }
    .check-item {
      display: flex;
      gap: 10px;
      padding: 10px 0;
      border-bottom: 1px solid var(--line);
    }
    .checkbox { font-family: monospace; font-weight: 700; white-space: nowrap; }
    .detail { font-size: 14px; color: var(--ink-muted); margin-top: 2px; }
    footer {
      margin-top: 36px;
      padding-top: 14px;
      border-top: 1px solid var(--line);
      font-size: 12px;
      color: var(--ink-muted);
      font-family: system-ui, -apple-system, sans-serif;
    }
    @media print {
      body { padding: 0; }
      main { max-width: 100%; }
    }
  </style>
</head>
<body>
  <main>
    <header>
      <div class="brand">FinePrint · Understand before you commit.</div>
      <h1>${escapeHtml(title)}</h1>
      <p class="muted">
        Source: ${escapeHtml(analysis.meta?.fileName ?? analysis.meta?.sourceType ?? 'Provided terms')}
        ${analysis.meta?.pageCount ? ` · ${analysis.meta.pageCount} page${analysis.meta.pageCount > 1 ? 's' : ''}` : ''}
        · ${escapeHtml(analysis.meta?.analyzedAt ?? new Date().toISOString())}
      </p>
    </header>

    ${isDemo ? `<div class="banner"><strong>SAMPLE ANALYSIS (DEMO MODE):</strong> This report was generated offline from a fictional sample subscription agreement without calling the Gemini API. It does not represent a live document upload.</div>` : ''}

    <section>
      <h2>Subscription Summary</h2>
      <div class="grid">
        <div class="card">
          <div class="card-label">Recurring Price</div>
          <div class="card-value">${escapeHtml(recurringText)}</div>
        </div>
        <div class="card">
          <div class="card-label">Trial Period</div>
          <div class="card-value">${escapeHtml(trialText)}</div>
        </div>
        <div class="card">
          <div class="card-label">Automatic Renewal</div>
          <div class="card-value">${escapeHtml(autoRenewText)}</div>
        </div>
        <div class="card">
          <div class="card-label">Currency</div>
          <div class="card-value">${escapeHtml(analysis.currency ?? 'Not specified')}</div>
        </div>
      </div>
      <p style="margin-top:12px;"><strong>First charge:</strong> ${escapeHtml(analysis.firstChargeSummary ?? 'Not specified in the provided terms.')}</p>
      <p><strong>Cancellation:</strong> ${escapeHtml(analysis.cancellationSummary ?? 'Not specified in the provided terms.')}</p>
      <p><strong>Refund policy:</strong> ${escapeHtml(analysis.refundSummary ?? 'Not specified in the provided terms.')}</p>
    </section>

    <section>
      <h2>Deterministic Cost Projections</h2>
      <p class="muted">Calculated using integer minor currency units by FinePrint's deterministic TypeScript calculator (not AI arithmetic).</p>
      <table>
        <thead>
          <tr>
            <th>Projection</th>
            <th>Projected Total</th>
            <th>Payment Breakdown &amp; Uncertainties</th>
          </tr>
        </thead>
        <tbody>${projectionRows}</tbody>
      </table>
    </section>

    <section>
      <h2>Source-Linked Findings (${analysis.findings.length})</h2>
      ${findingsHtml}
    </section>

    <section>
      <h2>Actionable Cancellation Checklist</h2>
      ${analysis.cancellation?.avoidableCostBasis ? `<div class="banner">${escapeHtml(analysis.cancellation.avoidableCostBasis)}</div>` : ''}
      <ul class="checklist">${checklistHtml}</ul>
    </section>

    <section>
      <h2>Missing Information</h2>
      ${missingHtml}
    </section>

    <section>
      <h2>Assumptions &amp; Analytical Basis</h2>
      ${assumptionsHtml}
    </section>

    ${questionsHtml ? `<section><h2>Questions to Ask Before Committing</h2>${questionsHtml}</section>` : ''}
    ${unverifiedHtml}

    <footer>
      FinePrint is a decision-intelligence tool, not legal or financial advice. Verify all terms directly in the provider's official agreement before committing.
    </footer>
  </main>
</body>
</html>`;
}

export function generateMarkdownReport(analysis: SubscriptionAnalysis): string {
  const lines: string[] = [];
  const title =
    [analysis.providerName, analysis.planName].filter(Boolean).join(' — ') ||
    'Subscription Terms Analysis';

  lines.push(`# FinePrint Report: ${title}`);
  lines.push('');
  lines.push('> Understand before you commit.');
  lines.push('');
  if (analysis.analysisSource === 'demo') {
    lines.push(
      '**SAMPLE ANALYSIS (DEMO MODE):** Generated offline from a fictional agreement without calling the Gemini API.'
    );
    lines.push('');
  }

  lines.push('## Summary');
  lines.push(
    `- **Recurring price:** ${
      analysis.recurringPrice
        ? `${formatMinorCurrency(analysis.recurringPrice.amountMinor, analysis.recurringPrice.currency)} / ${formatIntervalLabel(analysis.recurringPrice.interval)}`
        : 'Not specified in the provided terms.'
    }`
  );
  lines.push(
    `- **Trial:** ${
      analysis.trial
        ? `${analysis.trial.durationDays ?? 'Unspecified'} days (${formatMinorCurrency(analysis.trial.priceMinor ?? 0, analysis.currency)})`
        : 'None stated'
    }`
  );
  lines.push(
    `- **Automatic renewal:** ${
      analysis.autoRenewal === true
        ? 'Yes'
        : analysis.autoRenewal === false
          ? 'No'
          : 'Not specified in the provided terms.'
    }`
  );
  lines.push(
    `- **First charge:** ${analysis.firstChargeSummary ?? 'Not specified in the provided terms.'}`
  );
  lines.push(
    `- **Cancellation:** ${analysis.cancellationSummary ?? 'Not specified in the provided terms.'}`
  );
  lines.push(
    `- **Refund policy:** ${analysis.refundSummary ?? 'Not specified in the provided terms.'}`
  );
  lines.push('');

  lines.push('## Cost Projections (Deterministic Minor-Unit Math)');
  lines.push('| Period | Projected Total | Breakdown |');
  lines.push('| --- | --- | --- |');
  for (const p of analysis.projections) {
    const total =
      p.totalMinor !== null
        ? formatMinorCurrency(p.totalMinor, p.currency)
        : 'Cannot calculate';
    lines.push(`| ${p.months} month${p.months > 1 ? 's' : ''} | ${total} | ${p.breakdown.join('; ')} |`);
  }
  lines.push('');

  lines.push(`## Verified Source-Linked Findings (${analysis.findings.length})`);
  for (const f of analysis.findings) {
    lines.push(`### ${f.title} (${f.category} · ${f.severity} severity · ${f.confidence} confidence)`);
    lines.push(f.explanation);
    lines.push(`- **Why it matters:** ${f.whyItMatters}`);
    for (const ev of f.evidence) {
      const ref = ev.pageNumber ? `Page ${ev.pageNumber}` : 'Source text';
      lines.push(`> "${ev.quote}" — *${ref}${ev.section ? `, ${ev.section}` : ''}*`);
    }
    lines.push('');
  }

  lines.push('## Cancellation Checklist');
  if (analysis.cancellation?.checklist?.length) {
    for (const item of analysis.cancellation.checklist) {
      lines.push(`- [ ] **${item.step}** (${item.basis}) — ${item.detail}`);
    }
  } else {
    lines.push('- [ ] Confirm cancellation policy directly with the provider.');
  }
  lines.push('');

  lines.push('## Missing Information');
  for (const m of analysis.missingInformation) {
    lines.push(`- ${m}`);
  }
  lines.push('');

  lines.push('## Assumptions');
  for (const a of analysis.assumptions) {
    lines.push(`- ${a}`);
  }
  lines.push('');

  if (analysis.questionsToAsk?.length) {
    lines.push('## Questions to Ask Before Committing');
    for (const q of analysis.questionsToAsk) {
      lines.push(`- ${q}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function downloadHtmlReport(analysis: SubscriptionAnalysis): void {
  const html = generatePrintableHtmlReport(analysis);
  triggerDownload(
    html,
    'text/html;charset=utf-8',
    `fineprint-${safeFileSlug(analysis)}-report.html`
  );
}

export function downloadMarkdownReport(analysis: SubscriptionAnalysis): void {
  const md = generateMarkdownReport(analysis);
  triggerDownload(
    md,
    'text/markdown;charset=utf-8',
    `fineprint-${safeFileSlug(analysis)}-report.md`
  );
}

export function downloadJsonReport(analysis: SubscriptionAnalysis): void {
  const payload = JSON.stringify(
    {
      product: 'FinePrint',
      tagline: 'Understand before you commit.',
      exportedAt: new Date().toISOString(),
      analysis,
    },
    null,
    2
  );
  triggerDownload(
    payload,
    'application/json;charset=utf-8',
    `fineprint-${safeFileSlug(analysis)}-analysis.json`
  );
}
