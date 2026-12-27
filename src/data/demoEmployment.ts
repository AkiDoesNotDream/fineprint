import type {
  CompensationBreakdown,
  EmploymentAnalysis,
  EmploymentObligations,
} from '../types/employment.js';
import type { DocumentPage } from '../types/subscription.js';
import { computeCompensationSummary } from '../lib/employmentCalculator.js';
import {
  createEvidenceVerifier,
  verifyAndPartitionFindings,
} from '../lib/evidenceValidator.js';

/**
 * Deterministic fictional employment offer used solely for Demo Mode.
 * Exact specified fixture:
 * - ₹8,00,000 annual CTC
 * - ₹6,00,000 fixed compensation
 * - ₹1,00,000 variable compensation
 * - ₹50,000 joining bonus (1-year repayment condition)
 * - ₹50,000 employer benefits and contributions
 * - 90-day probation
 * - 60-day notice period
 */
export const DEMO_EMPLOYMENT_PAGES: DocumentPage[] = [
  {
    pageNumber: 1,
    text: `Northstar Labs Pvt. Ltd. — Employment Offer Letter (Fictional Sample Document)

Role: Associate Software Engineer
Location: Bengaluru (Hybrid — 3 days on-site per week)
Currency: INR

1. Compensation Structure (Total Annual CTC: ₹8,00,000)
Your total advertised annual Cost to Company (CTC) is ₹8,00,000, comprising:
- Annual Fixed Cash Compensation: ₹6,00,000 (₹50,000 gross per month before applicable statutory deductions and income tax/TDS).
- Annual Variable Performance Compensation: ₹1,00,000 (discretionary and linked to annual individual and company performance reviews).
- One-Time Joining Bonus: ₹50,000 (paid with first payroll cycle, subject to Section 3 repayment conditions).
- Employer Benefits & Contributions: ₹50,000 per year (employer Provident Fund contribution, gratuity allocation, and group medical insurance).`,
  },
  {
    pageNumber: 2,
    text: `2. Probation & Notice Period
You will be on probation for 90 days from your date of joining. Upon confirmation or during ongoing employment, either party may terminate the agreement by providing 60 days' written notice (or salary in lieu of notice solely at the company's discretion).

3. Joining Bonus Repayment Condition
If you voluntarily resign or are terminated for cause within 365 days (one year) of your joining date, the full ₹50,000 joining bonus must be repaid to Northstar Labs within 30 days of your last working day.

4. Confidentiality & Intellectual Property
You must keep all company source code, client data, and internal records strictly confidential during and after employment. All work created during your employment and related to company business shall be assigned to Northstar Labs.`,
  },
];

export function getDemoEmploymentPlainText(): string {
  return DEMO_EMPLOYMENT_PAGES.map(
    (p) => `[Page ${p.pageNumber}]\n${p.text}`
  ).join('\n\n');
}

export function buildDemoEmploymentAnalysis(): EmploymentAnalysis {
  const verifier = createEvidenceVerifier(DEMO_EMPLOYMENT_PAGES, true);

  const compEvidence = verifier.verifyList([
    {
      quote:
        'Your total advertised annual Cost to Company (CTC) is ₹8,00,000, comprising:',
      pageNumber: 1,
      section: '1. Compensation Structure',
    },
    {
      quote:
        'Annual Fixed Cash Compensation: ₹6,00,000 (₹50,000 gross per month before applicable statutory deductions and income tax/TDS).',
      pageNumber: 1,
      section: '1. Compensation Structure',
    },
  ]);

  const obligationEvidence = verifier.verifyList([
    {
      quote: 'You will be on probation for 90 days from your date of joining.',
      pageNumber: 2,
      section: '2. Probation & Notice Period',
    },
    {
      quote:
        "either party may terminate the agreement by providing 60 days' written notice (or salary in lieu of notice solely at the company's discretion).",
      pageNumber: 2,
      section: '2. Probation & Notice Period',
    },
    {
      quote:
        'If you voluntarily resign or are terminated for cause within 365 days (one year) of your joining date, the full ₹50,000 joining bonus must be repaid to Northstar Labs within 30 days of your last working day.',
      pageNumber: 2,
      section: '3. Joining Bonus Repayment Condition',
    },
  ]);

  const compensation: CompensationBreakdown = {
    currency: 'INR',
    headlineCtcAnnualMinor: 80_000_000, // ₹8,00,000
    fixedAnnualMinor: 60_000_000, // ₹6,00,000
    variableAnnualMinor: 10_000_000, // ₹1,00,000
    performanceBonusAnnualMinor: null,
    joiningBonusMinor: 5_000_000, // ₹50,000
    retentionBonusMinor: null,
    employerPfAnnualMinor: null,
    gratuityAnnualMinor: null,
    insuranceAndBenefitsAnnualMinor: 5_000_000, // ₹50,000 bundled employer benefits & contributions
    monthlyGrossStatedMinor: 5_000_000, // ₹50,000 gross/mo
    statedDeductionsMonthlyMinor: null,
    lineItems: [
      {
        label: 'Annual fixed cash compensation',
        amountMinor: 60_000_000,
        currency: 'INR',
        frequency: 'annual',
        kind: 'guaranteed',
        conditions: 'Paid monthly (₹50,000 gross/month) before employee deductions and tax.',
        evidence: compEvidence,
      },
      {
        label: 'Variable performance compensation',
        amountMinor: 10_000_000,
        currency: 'INR',
        frequency: 'annual',
        kind: 'conditional',
        conditions: 'Discretionary and linked to individual & company reviews.',
        evidence: verifier.verifyList([
          {
            quote:
              'Annual Variable Performance Compensation: ₹1,00,000 (discretionary and linked to annual individual and company performance reviews).',
            pageNumber: 1,
            section: '1. Compensation Structure',
          },
        ]),
      },
      {
        label: 'One-time joining bonus',
        amountMinor: 5_000_000,
        currency: 'INR',
        frequency: 'one_time',
        kind: 'conditional',
        conditions: 'Full repayment required if leaving within 365 days.',
        evidence: verifier.verifyList([
          {
            quote:
              'One-Time Joining Bonus: ₹50,000 (paid with first payroll cycle, subject to Section 3 repayment conditions).',
            pageNumber: 1,
            section: '1. Compensation Structure',
          },
        ]),
      },
      {
        label: 'Employer benefits & contributions',
        amountMinor: 5_000_000,
        currency: 'INR',
        frequency: 'annual',
        kind: 'non_cash_benefit',
        conditions: 'Bundled employer PF, gratuity allocation, and group medical insurance.',
        evidence: verifier.verifyList([
          {
            quote:
              'Employer Benefits & Contributions: ₹50,000 per year (employer Provident Fund contribution, gratuity allocation, and group medical insurance).',
            pageNumber: 1,
            section: '1. Compensation Structure',
          },
        ]),
      },
    ],
    evidence: compEvidence,
  };

  const obligations: EmploymentObligations = {
    probationPeriodDays: 90,
    probationSummary: '90 days from the date of joining.',
    noticePeriodDays: 60,
    noticePeriodProbationDays: null,
    noticeSummary:
      '60 days written notice; salary in lieu of notice is solely at the company’s discretion.',
    serviceBondDurationDays: null,
    serviceBondPenaltyMinor: null,
    serviceBondPenaltyCurrency: null,
    serviceBondSummary: 'Not specified in the provided terms.',
    trainingCostRecoveryMinor: null,
    trainingCostRecoverySummary: 'Not specified in the provided terms.',
    joiningBonusRepaymentDays: 365,
    joiningBonusRepaymentSummary:
      'Full ₹50,000 joining bonus must be repaid within 30 days if resigning or terminated for cause within 365 days (1 year).',
    retentionBonusConditions: 'Not specified in the provided terms.',
    nonCompeteSummary: 'Not specified in the provided terms.',
    nonSolicitationSummary: 'Not specified in the provided terms.',
    confidentialitySummary:
      'Keep company source code, client data, and internal records confidential during and after employment.',
    ipAssignmentSummary:
      'Work created during employment related to company business is assigned to Northstar Labs.',
    terminationSummary:
      '60 days written notice; payment in lieu is at company discretion. Termination for cause within 1 year triggers bonus repayment.',
    workLocationSummary: 'Bengaluru (Hybrid — 3 days on-site per week).',
    transferClauseSummary: 'Not specified in the provided terms.',
    workingHoursSummary: 'Not specified in the provided terms.',
    leaveConditionsSummary: 'Not specified in the provided terms.',
    evidence: obligationEvidence,
  };

  const { verifiedFindings, unverifiedFindings } = verifyAndPartitionFindings(
    [
      {
        id: 'emp-ctc-gap',
        title: 'Headline CTC is ₹8,00,000, but guaranteed cash pay is ₹6,00,000',
        category: 'Compensation',
        severity: 'high',
        explanation:
          'Only ₹6,00,000 per year (₹50,000 gross/month) is fixed guaranteed cash compensation. The remaining ₹2,00,000 consists of variable pay, a one-time joining bonus with clawback, and bundled employer contributions/benefits.',
        whyItMatters:
          'Do not budget rent or EMIs based on ₹8,00,000 ÷ 12 (₹66,667/month). Your actual gross fixed salary before deductions is ₹50,000/month.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'Annual Fixed Cash Compensation: ₹6,00,000 (₹50,000 gross per month before applicable statutory deductions and income tax/TDS).',
            pageNumber: 1,
            section: '1. Compensation Structure',
          },
        ],
      },
      {
        id: 'emp-variable-discretionary',
        title: '₹1,00,000 variable pay is discretionary',
        category: 'Variable & Bonus',
        severity: 'medium',
        explanation:
          'The ₹1,00,000 variable component depends on both individual and company performance reviews and is marked discretionary.',
        whyItMatters:
          'Payout can be reduced or zero during slow business cycles; confirm historical payout percentages with HR.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'Annual Variable Performance Compensation: ₹1,00,000 (discretionary and linked to annual individual and company performance reviews).',
            pageNumber: 1,
            section: '1. Compensation Structure',
          },
        ],
      },
      {
        id: 'emp-bonus-clawback',
        title: 'Full ₹50,000 joining bonus clawback for 365 days',
        category: 'Bond & Repayment',
        severity: 'high',
        explanation:
          'Leaving voluntarily or being terminated for cause within 1 year requires repaying 100% of the ₹50,000 joining bonus within 30 days of your last working day.',
        whyItMatters:
          'There is no pro-rated reduction after 6 or 9 months, and it does not state whether repayment is net-of-tax or gross-pre-tax.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'If you voluntarily resign or are terminated for cause within 365 days (one year) of your joining date, the full ₹50,000 joining bonus must be repaid to Northstar Labs within 30 days of your last working day.',
            pageNumber: 2,
            section: '3. Joining Bonus Repayment Condition',
          },
        ],
      },
      {
        id: 'emp-notice-period',
        title: '60-day notice period; buyout solely at company discretion',
        category: 'Notice Period',
        severity: 'medium',
        explanation:
          'Either party must give 60 days written notice. Paying salary in lieu of notice is only allowed if Northstar Labs agrees.',
        whyItMatters:
          'A 60-day notice period can make immediate switches harder if a future employer expects a 30-day joining window.',
        confidence: 'high',
        evidence: [
          {
            quote:
              "either party may terminate the agreement by providing 60 days' written notice (or salary in lieu of notice solely at the company's discretion).",
            pageNumber: 2,
            section: '2. Probation & Notice Period',
          },
        ],
      },
      {
        id: 'emp-probation-90',
        title: '90-day probation period without separate notice wording',
        category: 'Probation',
        severity: 'low',
        explanation:
          'Probation runs for 90 days from joining. The clause does not specify whether a shorter notice period applies during probation.',
        whyItMatters:
          'Clarify in writing whether probation carries a shorter exit notice and what metrics trigger confirmation.',
        confidence: 'high',
        evidence: [
          {
            quote: 'You will be on probation for 90 days from your date of joining.',
            pageNumber: 2,
            section: '2. Probation & Notice Period',
          },
        ],
      },
      {
        id: 'emp-ip-assignment',
        title: 'Broad confidentiality and IP assignment clause',
        category: 'Non-Compete & IP',
        severity: 'medium',
        explanation:
          'Company-related work created during employment is assigned to Northstar Labs, and confidentiality continues after employment ends.',
        whyItMatters:
          'If you build personal open-source or side projects, request written clarity on carving out unrelated after-hours work.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'All work created during your employment and related to company business shall be assigned to Northstar Labs.',
            pageNumber: 2,
            section: '4. Confidentiality & Intellectual Property',
          },
        ],
      },
    ],
    verifier
  );

  const computedCompensation = computeCompensationSummary(compensation);
  const charCount = DEMO_EMPLOYMENT_PAGES.reduce((acc, p) => acc + p.text.length, 0);

  return {
    documentType: 'employment',
    companyName: 'Northstar Labs Pvt. Ltd. (Sample Demo)',
    roleTitle: 'Associate Software Engineer',
    currency: 'INR',
    joiningDateText: 'Not specified in the provided terms.',
    compensation,
    computedCompensation,
    obligations,
    findings: verifiedFindings,
    missingInformation: [
      'Exact breakup inside ₹50,000 employer benefits (how much is PF vs gratuity vs insurance coverage).',
      'Employee PF deduction amount and exact monthly payroll deductions.',
      'Annual leave, sick leave, and working-hours expectations.',
      'Whether joining bonus repayment is gross (pre-tax) or net (post-tax) if triggered.',
      'Notice period specifically during the 90-day probation period.',
    ],
    assumptions: [
      'SAMPLE ANALYSIS — Generated deterministically from a fictional employment offer without calling the Gemini API.',
      'Monthly fixed gross (₹50,000) is calculated strictly from ₹6,00,000 fixed cash compensation ÷ 12 — NOT headline CTC.',
      'Take-home pay depends on user-entered tax regime, employee PF, and professional tax assumptions.',
    ],
    ambiguities: [
      '“Notice in lieu solely at the company’s discretion” leaves open whether you can buy out your notice period if switching jobs.',
      '“Terminated for cause” is not defined in the offer letter excerpts.',
    ],
    questionsToAsk: [
      'Can you share the exact monthly salary breakup showing Basic, HRA, Special Allowance, and Employer vs Employee PF?',
      'Is the ₹50,000 joining bonus repayment calculated on the pre-tax gross or post-tax net amount credited?',
      'What has the average variable payout percentage been over the last 2–3 review cycles?',
      'Does a shorter notice period apply during the 90-day probation window?',
      'Are unrelated personal/open-source projects outside work hours excluded from IP assignment?',
    ],
    itemsRequiringProfessionalReview: [
      'Review joining-bonus repayment and broad IP assignment clauses with a qualified employment lawyer if you have concerns or existing side projects.',
      'Confirm actual TDS / tax-regime take-home estimates with a qualified tax professional.',
    ],
    analysisSource: 'demo',
    meta: {
      sourceType: 'demo',
      fileName: 'northstar-labs-offer-sample.pdf (fictional demo)',
      pageCount: 2,
      characterCount: charCount,
      analyzedAt: 'Sample demo (offline deterministic fixture)',
      disclaimer:
        'Sample Analysis: Fictional Northstar Labs employment offer demonstrating FinePrint offline. Not legal or tax advice.',
    },
    unverifiedFindings,
    verificationSummary: verifier.getSummary(),
  };
}

/** Secondary fictional offer solely for demonstrating Offer Comparison out of the box. */
export function buildSampleComparisonOfferB(): EmploymentAnalysis {
  const verifier = createEvidenceVerifier(
    [
      {
        pageNumber: 1,
        text: `CivicGrid Systems — Associate Engineer Offer (Comparison Sample B)
Total Annual CTC: ₹7,80,000
Fixed Annual Cash Compensation: ₹6,60,000 (₹55,000 gross/month)
Variable Performance Bonus: ₹60,000
Joining Bonus: None
Employer PF & Insurance: ₹60,000 per year
Probation: 60 days. Notice period: 30 days. No bond or clawback.`,
      },
    ],
    true
  );

  const comp: CompensationBreakdown = {
    currency: 'INR',
    headlineCtcAnnualMinor: 78_000_000, // ₹7,80,000 (LOWER headline CTC than Offer A!)
    fixedAnnualMinor: 66_000_000, // ₹6,60,000 (HIGHER guaranteed cash than Offer A!)
    variableAnnualMinor: 6_000_000, // ₹60,000
    performanceBonusAnnualMinor: null,
    joiningBonusMinor: 0,
    retentionBonusMinor: null,
    employerPfAnnualMinor: null,
    gratuityAnnualMinor: null,
    insuranceAndBenefitsAnnualMinor: 6_000_000, // ₹60,000
    monthlyGrossStatedMinor: 5_500_000, // ₹55,000/mo
    statedDeductionsMonthlyMinor: null,
    lineItems: [],
    evidence: [],
  };

  return {
    documentType: 'employment',
    companyName: 'CivicGrid Systems (Sample Offer B)',
    roleTitle: 'Associate Engineer',
    currency: 'INR',
    joiningDateText: 'Not specified',
    compensation: comp,
    computedCompensation: computeCompensationSummary(comp),
    obligations: {
      probationPeriodDays: 60,
      probationSummary: '60 days from joining.',
      noticePeriodDays: 30,
      noticePeriodProbationDays: 15,
      noticeSummary: '30 days written notice after confirmation (15 days during probation).',
      serviceBondDurationDays: null,
      serviceBondPenaltyMinor: null,
      serviceBondPenaltyCurrency: null,
      serviceBondSummary: 'No service bond.',
      trainingCostRecoveryMinor: null,
      trainingCostRecoverySummary: 'None stated.',
      joiningBonusRepaymentDays: null,
      joiningBonusRepaymentSummary: 'No joining bonus clawback.',
      retentionBonusConditions: null,
      nonCompeteSummary: null,
      nonSolicitationSummary: null,
      confidentialitySummary: 'Standard confidentiality.',
      ipAssignmentSummary: 'Work-related IP assigned.',
      terminationSummary: '30 days notice.',
      workLocationSummary: 'Pune (Hybrid).',
      transferClauseSummary: null,
      workingHoursSummary: null,
      leaveConditionsSummary: null,
      evidence: [],
    },
    findings: [],
    missingInformation: ['Exact tax/PF breakup not listed in summary comparison fixture.'],
    assumptions: ['SAMPLE OFFER B — Fictional comparison fixture with lower CTC (₹7.8L) but higher fixed cash (₹6.6L).'],
    ambiguities: [],
    questionsToAsk: [],
    itemsRequiringProfessionalReview: [],
    analysisSource: 'demo',
    meta: {
      sourceType: 'demo',
      fileName: 'civicgrid-sample-offer-b.pdf (fictional demo)',
      pageCount: 1,
      characterCount: 300,
      analyzedAt: 'Sample comparison fixture',
      disclaimer: 'Fictional Offer B for demonstrating Offer Comparison.',
    },
    unverifiedFindings: [],
    verificationSummary: verifier.getSummary(),
  };
}
