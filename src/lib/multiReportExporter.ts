import type {
  EmploymentAnalysis,
  EmploymentWhatIfResult,
} from '../types/employment.js';
import type { RentalAnalysis, RentalExitResult } from '../types/rental.js';
import type { Finding } from '../types/subscription.js';
import { formatMinorCurrency } from './formatters.js';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function slug(parts: Array<string | null | undefined>, fallback: string): string {
  const joined = parts
    .filter(Boolean)
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return joined || fallback;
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

function fmtMoney(minor: number | null | undefined, currency: string | null | undefined): string {
  if (minor === null || minor === undefined) return 'Not specified';
  return formatMinorCurrency(minor, currency, { trimZeroFraction: true });
}

function renderFindingsHtml(findings: Finding[]): string {
  if (!findings.length) return '<p>No verified findings with matched quotations were returned.</p>';
  return findings
    .map((f) => {
      const evHtml = f.evidence
        .map(
          (ev) => `
            <blockquote>
              “${escapeHtml(ev.quote)}”
              <cite>${ev.pageNumber ? `Page ${ev.pageNumber}` : 'Source text'}${ev.section ? ` · ${escapeHtml(ev.section)}` : ''}${ev.verified === true ? ' · Verified exact quote' : ''}</cite>
            </blockquote>`
        )
        .join('');
      return `
        <article class="finding">
          <div class="tags">
            <span class="tag">${escapeHtml(f.category)}</span>
            <span class="tag tag-strong">Severity: ${escapeHtml(f.severity)}</span>
            <span class="tag">Confidence: ${escapeHtml(f.confidence)}</span>
          </div>
          <h3>${escapeHtml(f.title)}</h3>
          <p>${escapeHtml(f.explanation)}</p>
          <p class="muted"><strong>Practical impact:</strong> ${escapeHtml(f.whyItMatters)}</p>
          ${evHtml}
        </article>`;
    })
    .join('');
}

function wrapReportHtml(title: string, badge: string, bodyHtml: string, footerNote: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>FinePrint — ${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 36px 20px; background: #E9EDEC; color: #121413; font-family: Outfit, Arial, sans-serif; line-height: 1.55; }
    main { max-width: 880px; margin: 0 auto; background: #FFFFFF; border-radius: 24px; padding: 36px; }
    header { border-bottom: 1px solid #D5DAD8; padding-bottom: 18px; margin-bottom: 24px; }
    .eyebrow { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: #4E5451; font-weight: 600; }
    h1 { font-size: 30px; margin: 6px 0 8px; font-weight: 500; }
    h2 { font-size: 20px; margin: 28px 0 12px; padding-bottom: 6px; border-bottom: 1px solid #D5DAD8; font-weight: 500; }
    h3 { font-size: 16px; margin: 8px 0 4px; font-weight: 600; }
    .banner { background: #DFF24F; border-radius: 14px; padding: 12px 16px; font-size: 13px; margin: 14px 0 20px; }
    .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .card { background: #F6F8F7; border-radius: 16px; padding: 14px; }
    .label { font-size: 12px; color: #4E5451; text-transform: uppercase; letter-spacing: 0.05em; }
    .val { font-size: 18px; font-weight: 600; margin-top: 4px; }
    .muted { color: #4E5451; font-size: 14px; }
    .finding { background: #F6F8F7; border-radius: 16px; padding: 14px 16px; margin-bottom: 12px; break-inside: avoid; }
    .tags { display: flex; flex-wrap: wrap; gap: 6px; }
    .tag { font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; padding: 2px 8px; border-radius: 99px; background: #E9EDEC; }
    .tag-strong { background: #121413; color: #FFFFFF; }
    blockquote { margin: 10px 0 0; padding: 10px 14px; background: #FFFFFF; border-left: 3px solid #121413; border-radius: 8px; font-size: 14px; }
    cite { display: block; margin-top: 4px; font-style: normal; font-size: 12px; color: #4E5451; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 14px; }
    th, td { border-bottom: 1px solid #D5DAD8; padding: 10px 8px; text-align: left; vertical-align: top; }
    ul { padding-left: 20px; }
    footer { margin-top: 32px; padding-top: 14px; border-top: 1px solid #D5DAD8; font-size: 12px; color: #4E5451; }
    @media print { body { background: #FFFFFF; padding: 0; } main { padding: 0; border-radius: 0; } }
  </style>
</head>
<body>
  <main>
    <header>
      <div class="eyebrow">FinePrint · ${escapeHtml(badge)}</div>
      <h1>${escapeHtml(title)}</h1>
    </header>
    ${bodyHtml}
    <footer>${escapeHtml(footerNote)}</footer>
  </main>
</body>
</html>`;
}

export function generateEmploymentHtmlReport(
  a: EmploymentAnalysis,
  scenario?: EmploymentWhatIfResult | null
): string {
  const title = [a.companyName, a.roleTitle].filter(Boolean).join(' — ') || 'Employment Offer Analysis';
  const comp = a.computedCompensation;
  const o = a.obligations;

  const body = `
    <p class="muted">Source: ${escapeHtml(a.meta.fileName ?? a.meta.sourceType)}${a.meta.pageCount ? ` · ${a.meta.pageCount} pages` : ''} · ${escapeHtml(a.meta.analyzedAt)}</p>
    ${a.analysisSource === 'demo' ? '<div class="banner"><strong>SAMPLE ANALYSIS (DEMO MODE):</strong> Generated offline from a fictional offer letter without calling Gemini.</div>' : ''}
    <section>
      <h2>Compensation Breakdown (Deterministic Minor-Unit Math)</h2>
      <div class="grid">
        <div class="card"><div class="label">Guaranteed Annual Cash (Fixed)</div><div class="val">${escapeHtml(fmtMoney(comp?.guaranteedCashAnnualMinor, a.currency))}</div></div>
        <div class="card"><div class="label">Advertised Headline CTC</div><div class="val">${escapeHtml(fmtMoney(a.compensation.headlineCtcAnnualMinor, a.currency))}</div></div>
        <div class="card"><div class="label">Monthly Fixed Gross</div><div class="val">${escapeHtml(fmtMoney(comp?.fixedMonthlyGrossMinor, a.currency))}</div></div>
        <div class="card"><div class="label">Variable / Performance Pay</div><div class="val">${escapeHtml(fmtMoney(comp?.variableAnnualMinor, a.currency))}</div></div>
        <div class="card"><div class="label">Joining Bonus (One-time)</div><div class="val">${escapeHtml(fmtMoney(a.compensation.joiningBonusMinor, a.currency))}</div></div>
        <div class="card"><div class="label">Employer Benefits &amp; Contributions</div><div class="val">${escapeHtml(fmtMoney(comp?.employerBenefitsAndContribAnnualMinor, a.currency))}</div></div>
      </div>
      ${comp ? `<p class="muted" style="margin-top:10px;">${escapeHtml(comp.reconciliationNote)}</p>` : ''}
    </section>
    <section>
      <h2>Key Employment Obligations</h2>
      <table>
        <tbody>
          <tr><th>Probation Period</th><td>${escapeHtml(o.probationPeriodDays !== null ? `${o.probationPeriodDays} days` : o.probationSummary || 'Not specified')}</td></tr>
          <tr><th>Notice Period</th><td>${escapeHtml(o.noticePeriodDays !== null ? `${o.noticePeriodDays} days` : o.noticeSummary || 'Not specified')}</td></tr>
          <tr><th>Joining Bonus Repayment</th><td>${escapeHtml(o.joiningBonusRepaymentSummary || 'Not specified')}</td></tr>
          <tr><th>Service Bond / Training Recovery</th><td>${escapeHtml(o.serviceBondSummary || o.trainingCostRecoverySummary || 'Not specified')}</td></tr>
          <tr><th>Non-Compete / IP / Confidentiality</th><td>${escapeHtml([o.nonCompeteSummary, o.ipAssignmentSummary, o.confidentialitySummary].filter(Boolean).join(' · ') || 'Not specified')}</td></tr>
          <tr><th>Location &amp; Hours</th><td>${escapeHtml([o.workLocationSummary, o.workingHoursSummary].filter(Boolean).join(' · ') || 'Not specified')}</td></tr>
        </tbody>
      </table>
    </section>
    ${scenario ? `<section><h2>What-If Exit Scenario</h2><div class="card"><strong>${escapeHtml(scenario.verdictTitle)}</strong><p>${escapeHtml(scenario.explanation)}</p></div></section>` : ''}
    <section><h2>Verified Source-Linked Findings (${a.findings.length})</h2>${renderFindingsHtml(a.findings)}</section>
    <section><h2>Questions to Clarify</h2><ul>${a.questionsToAsk.map((q) => `<li>${escapeHtml(q)}</li>`).join('')}</ul></section>
    <section><h2>Missing Information &amp; Assumptions</h2><ul>${[...a.missingInformation, ...a.assumptions].map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul></section>
    <section><h2>Items Requiring Professional Review</h2><ul>${a.itemsRequiringProfessionalReview.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul></section>`;

  return wrapReportHtml(title, 'Employment Offer Intelligence', body, a.meta.disclaimer);
}

export function generateRentalHtmlReport(
  a: RentalAnalysis,
  scenario?: RentalExitResult | null
): string {
  const title = a.propertyLabel || a.landlordName || 'Rental Agreement Analysis';
  const c = a.computedCosts;

  const body = `
    <p class="muted">Source: ${escapeHtml(a.meta.fileName ?? a.meta.sourceType)}${a.meta.pageCount ? ` · ${a.meta.pageCount} pages` : ''} · ${escapeHtml(a.meta.analyzedAt)}</p>
    ${a.analysisSource === 'demo' ? '<div class="banner"><strong>SAMPLE ANALYSIS (DEMO MODE):</strong> Generated offline from a fictional rental agreement without calling Gemini.</div>' : ''}
    <section>
      <h2>Rental Financial Summary</h2>
      <div class="grid">
        <div class="card"><div class="label">Monthly Rent</div><div class="val">${escapeHtml(fmtMoney(a.financials.monthlyRentMinor, a.currency))}</div></div>
        <div class="card"><div class="label">Security Deposit</div><div class="val">${escapeHtml(fmtMoney(a.deposit.depositAmountMinor ?? a.financials.securityDepositMinor, a.currency))}</div></div>
        <div class="card"><div class="label">Upfront Cash Required</div><div class="val">${escapeHtml(fmtMoney(c?.initialUpfrontMinor, a.currency))}</div></div>
        <div class="card"><div class="label">6-Month / 12-Month Rent</div><div class="val">${escapeHtml(`${fmtMoney(c?.totalSixMonthsRentAndMaintMinor, a.currency)} / ${fmtMoney(c?.totalTwelveMonthsRentAndMaintMinor, a.currency)}`)}</div></div>
        <div class="card"><div class="label">Lock-In / Notice</div><div class="val">${escapeHtml(`${a.tenancy.lockInMonths ?? '?'} mo / ${a.tenancy.noticePeriodMonths ?? '?'} mo`)}</div></div>
        <div class="card"><div class="label">Annual Escalation</div><div class="val">${escapeHtml(a.financials.annualEscalationPercent !== null ? `${a.financials.annualEscalationPercent}%` : 'Not specified')}</div></div>
      </div>
    </section>
    <section>
      <h2>Deposit Refund &amp; Tenancy Terms</h2>
      <table>
        <tbody>
          <tr><th>Refund Deadline</th><td>${escapeHtml(a.deposit.refundDeadlineSummary || 'Not specified')}</td></tr>
          <tr><th>Permitted Deductions</th><td>${escapeHtml(a.deposit.permittedDeductions.join(', ') || 'Not specified')}</td></tr>
          <tr><th>Maintenance &amp; Repairs</th><td>${escapeHtml(a.tenancy.maintenanceResponsibilitiesSummary || 'Not specified')}</td></tr>
          <tr><th>Utilities</th><td>${escapeHtml(a.financials.utilityResponsibilitiesSummary || 'Not specified')}</td></tr>
          <tr><th>Subletting / Pets / Guests</th><td>${escapeHtml([a.tenancy.sublettingSummary, a.tenancy.petPolicySummary, a.tenancy.occupancyAndGuestSummary].filter(Boolean).join(' · ') || 'Not specified')}</td></tr>
        </tbody>
      </table>
    </section>
    ${scenario ? `<section><h2>Exit Scenario Estimate</h2><div class="card"><strong>${escapeHtml(scenario.verdictTitle)}</strong><p>${escapeHtml(scenario.explanation)}</p><p class="muted">${escapeHtml(scenario.guaranteedVsEstimatedNote)}</p></div></section>` : ''}
    <section><h2>Verified Source-Linked Findings (${a.findings.length})</h2>${renderFindingsHtml(a.findings)}</section>
    <section><h2>Questions to Clarify</h2><ul>${a.questionsToAsk.map((q) => `<li>${escapeHtml(q)}</li>`).join('')}</ul></section>
    <section><h2>Missing Information &amp; Assumptions</h2><ul>${[...a.missingInformation, ...a.assumptions].map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul></section>
    <section><h2>Items Requiring Professional Review</h2><ul>${a.itemsRequiringProfessionalReview.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul></section>`;

  return wrapReportHtml(title, 'Rental Agreement Intelligence', body, a.meta.disclaimer);
}

export function generateEmploymentMarkdownReport(a: EmploymentAnalysis): string {
  const c = a.computedCompensation;
  const lines = [
    `# FinePrint Employment Report: ${[a.companyName, a.roleTitle].filter(Boolean).join(' — ') || 'Offer Analysis'}`,
    '',
    a.analysisSource === 'demo' ? '**SAMPLE ANALYSIS (DEMO MODE)**\n' : '',
    '## Compensation Summary',
    `- **Guaranteed annual cash (fixed):** ${fmtMoney(c?.guaranteedCashAnnualMinor, a.currency)}`,
    `- **Monthly fixed gross:** ${fmtMoney(c?.fixedMonthlyGrossMinor, a.currency)}`,
    `- **Headline CTC:** ${fmtMoney(a.compensation.headlineCtcAnnualMinor, a.currency)}`,
    `- **Variable / performance pay:** ${fmtMoney(c?.variableAnnualMinor, a.currency)}`,
    `- **Joining bonus:** ${fmtMoney(a.compensation.joiningBonusMinor, a.currency)}`,
    `- **Employer benefits & contributions:** ${fmtMoney(c?.employerBenefitsAndContribAnnualMinor, a.currency)}`,
    '',
    '## Obligations',
    `- **Probation:** ${a.obligations.probationPeriodDays ?? 'Not specified'} days`,
    `- **Notice period:** ${a.obligations.noticePeriodDays ?? 'Not specified'} days`,
    `- **Bonus repayment:** ${a.obligations.joiningBonusRepaymentSummary || 'Not specified'}`,
    '',
    `## Findings (${a.findings.length})`,
    ...a.findings.flatMap((f) => [
      `### ${f.title} (${f.severity})`,
      f.explanation,
      ...f.evidence.map((e) => `> "${e.quote}" (${e.pageNumber ? `Page ${e.pageNumber}` : 'Source text'})`),
      '',
    ]),
    '## Questions to Ask',
    ...a.questionsToAsk.map((q) => `- ${q}`),
  ];
  return lines.join('\n');
}

export function generateRentalMarkdownReport(a: RentalAnalysis): string {
  const c = a.computedCosts;
  const lines = [
    `# FinePrint Rental Report: ${a.propertyLabel || 'Rental Agreement'}`,
    '',
    a.analysisSource === 'demo' ? '**SAMPLE ANALYSIS (DEMO MODE)**\n' : '',
    '## Financial Summary',
    `- **Monthly rent:** ${fmtMoney(a.financials.monthlyRentMinor, a.currency)}`,
    `- **Security deposit:** ${fmtMoney(a.deposit.depositAmountMinor, a.currency)}`,
    `- **Initial upfront cash:** ${fmtMoney(c?.initialUpfrontMinor, a.currency)}`,
    `- **6-month rent:** ${fmtMoney(c?.totalSixMonthsRentAndMaintMinor, a.currency)}`,
    `- **12-month rent:** ${fmtMoney(c?.totalTwelveMonthsRentAndMaintMinor, a.currency)}`,
    `- **Annual escalation:** ${a.financials.annualEscalationPercent ?? 'Not specified'}%`,
    '',
    '## Tenancy & Deposit',
    `- **Lock-in:** ${a.tenancy.lockInMonths ?? 'Not specified'} months`,
    `- **Notice period:** ${a.tenancy.noticePeriodMonths ?? 'Not specified'} months`,
    `- **Refund deadline:** ${a.deposit.refundDeadlineSummary || 'Not specified'}`,
    '',
    `## Findings (${a.findings.length})`,
    ...a.findings.flatMap((f) => [
      `### ${f.title} (${f.severity})`,
      f.explanation,
      ...f.evidence.map((e) => `> "${e.quote}" (${e.pageNumber ? `Page ${e.pageNumber}` : 'Source text'})`),
      '',
    ]),
    '## Questions to Ask',
    ...a.questionsToAsk.map((q) => `- ${q}`),
  ];
  return lines.join('\n');
}

export function downloadEmploymentHtml(a: EmploymentAnalysis): void {
  triggerDownload(
    generateEmploymentHtmlReport(a),
    'text/html;charset=utf-8',
    `fineprint-employment-${slug([a.companyName, a.roleTitle], 'offer')}-report.html`
  );
}
export function downloadEmploymentMarkdown(a: EmploymentAnalysis): void {
  triggerDownload(
    generateEmploymentMarkdownReport(a),
    'text/markdown;charset=utf-8',
    `fineprint-employment-${slug([a.companyName, a.roleTitle], 'offer')}-report.md`
  );
}
export function downloadEmploymentJson(a: EmploymentAnalysis): void {
  triggerDownload(
    JSON.stringify({ product: 'FinePrint', documentType: 'employment', analysis: a }, null, 2),
    'application/json;charset=utf-8',
    `fineprint-employment-${slug([a.companyName, a.roleTitle], 'offer')}.json`
  );
}

export function downloadRentalHtml(a: RentalAnalysis): void {
  triggerDownload(
    generateRentalHtmlReport(a),
    'text/html;charset=utf-8',
    `fineprint-rental-${slug([a.propertyLabel], 'agreement')}-report.html`
  );
}
export function downloadRentalMarkdown(a: RentalAnalysis): void {
  triggerDownload(
    generateRentalMarkdownReport(a),
    'text/markdown;charset=utf-8',
    `fineprint-rental-${slug([a.propertyLabel], 'agreement')}-report.md`
  );
}
export function downloadRentalJson(a: RentalAnalysis): void {
  triggerDownload(
    JSON.stringify({ product: 'FinePrint', documentType: 'rental', analysis: a }, null, 2),
    'application/json;charset=utf-8',
    `fineprint-rental-${slug([a.propertyLabel], 'agreement')}.json`
  );
}
