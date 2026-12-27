import type {
  RentalAnalysis,
  RentalFinancialTerms,
  SecurityDepositTerms,
  TenancyConditions,
} from '../types/rental.js';
import type { DocumentPage } from '../types/subscription.js';
import {
  createEvidenceVerifier,
  verifyAndPartitionFindings,
} from '../lib/evidenceValidator.js';
import { computeRentalCostProjection } from '../lib/rentalCalculator.js';

/**
 * Deterministic fictional rental agreement used solely for Demo Mode.
 * Exact specified fixture:
 * - ₹15,000 monthly rent
 * - ₹45,000 security deposit
 * - 6-month lock-in
 * - 2-month notice period
 * - 5% annual rent escalation
 * - Specific maintenance responsibilities
 * - Deposit refund deadline (30 days after key handover)
 * - Contractual damage deduction provisions
 */
export const DEMO_RENTAL_PAGES: DocumentPage[] = [
  {
    pageNumber: 1,
    text: `Leave & License / Residential Rental Agreement — Flat 4B, Maple Residency (Fictional Sample Document)

Landlord: Rajesh Nair
Tenant: Ananya Rao
Currency: INR
Term: 11 months (renewable by mutual written agreement)

1. Rent, Deposit & Escalation
The monthly rent is ₹15,000, payable on or before the 5th day of each calendar month. Standard society maintenance charges are included in the monthly rent. The Tenant shall pay an interest-free refundable security deposit of ₹45,000 prior to handover of keys. Upon renewal after 12 months, monthly rent shall escalate by 5% annually.

2. Utilities & Maintenance Responsibilities
Electricity, water, cooking gas, and broadband bills shall be paid directly by the Tenant. The Tenant is responsible for routine upkeep and minor repairs (such as bulbs, taps, and locks up to ₹1,000 per incident), while the Landlord is responsible for major structural, roofing, concealed plumbing, and electrical wiring repairs.`,
  },
  {
    pageNumber: 2,
    text: `3. Lock-In Period & Notice Period
This agreement has a mandatory 6-month lock-in period from the commencement date. After the lock-in period, either party may terminate the agreement by giving 2 months' prior written notice. Subletting or transferring occupancy without the Landlord's written consent is prohibited.

4. Security Deposit Refund & Damage Deductions
The Landlord shall refund the ₹45,000 security deposit within 30 days of vacant handover of keys and joint exit inspection. Permitted deductions are strictly limited to unpaid rent, pending utility bills, and actual documented repair costs for damage beyond normal wear and tear supported by vendor invoices or receipts. Normal wear and tear shall not be deducted.`,
  },
];

export function getDemoRentalPlainText(): string {
  return DEMO_RENTAL_PAGES.map(
    (p) => `[Page ${p.pageNumber}]\n${p.text}`
  ).join('\n\n');
}

export function buildDemoRentalAnalysis(): RentalAnalysis {
  const verifier = createEvidenceVerifier(DEMO_RENTAL_PAGES, true);

  const finEvidence = verifier.verifyList([
    {
      quote:
        'The monthly rent is ₹15,000, payable on or before the 5th day of each calendar month. Standard society maintenance charges are included in the monthly rent.',
      pageNumber: 1,
      section: '1. Rent, Deposit & Escalation',
    },
    {
      quote:
        'The Tenant shall pay an interest-free refundable security deposit of ₹45,000 prior to handover of keys. Upon renewal after 12 months, monthly rent shall escalate by 5% annually.',
      pageNumber: 1,
      section: '1. Rent, Deposit & Escalation',
    },
  ]);

  const tenancyEvidence = verifier.verifyList([
    {
      quote:
        "This agreement has a mandatory 6-month lock-in period from the commencement date. After the lock-in period, either party may terminate the agreement by giving 2 months' prior written notice.",
      pageNumber: 2,
      section: '3. Lock-In Period & Notice Period',
    },
  ]);

  const depositEvidence = verifier.verifyList([
    {
      quote:
        'The Landlord shall refund the ₹45,000 security deposit within 30 days of vacant handover of keys and joint exit inspection.',
      pageNumber: 2,
      section: '4. Security Deposit Refund & Damage Deductions',
    },
    {
      quote:
        'Permitted deductions are strictly limited to unpaid rent, pending utility bills, and actual documented repair costs for damage beyond normal wear and tear supported by vendor invoices or receipts.',
      pageNumber: 2,
      section: '4. Security Deposit Refund & Damage Deductions',
    },
  ]);

  const financials: RentalFinancialTerms = {
    currency: 'INR',
    monthlyRentMinor: 1_500_000, // ₹15,000
    securityDepositMinor: 4_500_000, // ₹45,000
    advanceRentMinor: null,
    advanceRentMonths: null,
    monthlyMaintenanceMinor: 0,
    maintenanceIncludedInRent: true,
    annualEscalationPercent: 5,
    escalationSummary: '5% annual rent escalation upon renewal after 12 months.',
    paymentDueDayOfMonth: 5,
    paymentDueSummary: 'Payable on or before the 5th day of each calendar month.',
    latePaymentPenaltySummary: 'Not specified in the provided terms.',
    utilityResponsibilitiesSummary:
      'Electricity, water, cooking gas, and broadband paid directly by the Tenant.',
    brokerageFeeMinor: null,
    otherUpfrontFeesMinor: null,
    additionalFeesSummary: 'Not specified in the provided terms.',
    evidence: finEvidence,
  };

  const tenancy: TenancyConditions = {
    startDateText: 'Not specified in the provided terms.',
    endDateText: 'Not specified in the provided terms.',
    agreementDurationMonths: 11,
    lockInMonths: 6,
    lockInSummary: 'Mandatory 6-month lock-in period from commencement date.',
    noticePeriodMonths: 2,
    noticePeriodDays: null,
    noticeSummary: '2 months prior written notice required after the lock-in period.',
    renewalSummary: 'Renewable by mutual written agreement (5% annual escalation).',
    terminationSummary:
      'After 6-month lock-in, either party may terminate with 2 months prior written notice.',
    earlyTerminationPenaltyMinor: null,
    earlyTerminationPenaltyMonths: null,
    sublettingSummary: 'Prohibited without Landlord written consent.',
    occupancyAndGuestSummary: 'Not specified in the provided terms.',
    petPolicySummary: 'Not specified in the provided terms.',
    maintenanceResponsibilitiesSummary:
      'Standard society maintenance included in rent. Tenant handles routine upkeep and minor repairs up to ₹1,000 per incident; Landlord handles major structural, roofing, concealed plumbing, and electrical wiring repairs.',
    repairResponsibilitiesSummary:
      'Minor repairs (bulbs, taps, locks up to ₹1,000) by Tenant; major structural/plumbing/wiring repairs by Landlord.',
    paintingAndCleaningSummary: null,
    paintingDeductionMinor: null,
    paintingDeductionMonths: null,
    evidence: tenancyEvidence,
  };

  const deposit: SecurityDepositTerms = {
    depositAmountMinor: 4_500_000, // ₹45,000
    refundConditionsSummary:
      'Interest-free refundable deposit returned after vacant handover of keys and joint exit inspection.',
    permittedDeductions: [
      'Unpaid rent',
      'Pending utility bills',
      'Actual documented repair costs beyond normal wear and tear (supported by vendor invoices/receipts)',
    ],
    propertyDamageSummary:
      'Only actual documented damage beyond normal wear and tear; normal wear and tear is explicitly excluded.',
    inspectionRequirementsSummary:
      'Joint exit inspection upon vacant handover of keys.',
    refundDeadlineDays: 30,
    refundDeadlineSummary: 'Within 30 days of vacant handover and joint inspection.',
    disputeResolutionSummary: 'Not specified in the provided terms.',
    evidence: depositEvidence,
  };

  const { verifiedFindings, unverifiedFindings } = verifyAndPartitionFindings(
    [
      {
        id: 'rent-lockin-6',
        title: '6-month mandatory lock-in period',
        category: 'Lock-in & Notice',
        severity: 'high',
        explanation:
          'You are committed to a mandatory 6-month lock-in period from commencement before standard notice-based termination applies.',
        whyItMatters:
          'Leaving after Month 2 exposes you to remaining lock-in rent (up to ₹60,000) unless the landlord agrees to release you.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'This agreement has a mandatory 6-month lock-in period from the commencement date.',
            pageNumber: 2,
            section: '3. Lock-In Period & Notice Period',
          },
        ],
      },
      {
        id: 'rent-notice-2mo',
        title: '2-month written notice required after lock-in',
        category: 'Lock-in & Notice',
        severity: 'medium',
        explanation:
          'Either party must give 2 months prior written notice to terminate the agreement after the 6-month lock-in ends.',
        whyItMatters:
          'Leaving without giving 2 months notice creates a ₹30,000 notice-rent exposure.',
        confidence: 'high',
        evidence: [
          {
            quote:
              "After the lock-in period, either party may terminate the agreement by giving 2 months' prior written notice.",
            pageNumber: 2,
            section: '3. Lock-In Period & Notice Period',
          },
        ],
      },
      {
        id: 'rent-deposit-45k',
        title: '₹45,000 deposit with 30-day refund deadline & receipt rule',
        category: 'Security Deposit',
        severity: 'low',
        explanation:
          'Deposit equals 3 months of rent, must be refunded within 30 days of key handover, and deductions require vendor invoices/receipts.',
        whyItMatters:
          'Requiring vendor invoices protects against arbitrary damage deductions; take dated move-in and move-out photos to back up normal wear and tear.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'The Landlord shall refund the ₹45,000 security deposit within 30 days of vacant handover of keys and joint exit inspection.',
            pageNumber: 2,
            section: '4. Security Deposit Refund & Damage Deductions',
          },
        ],
      },
      {
        id: 'rent-escalation-5pct',
        title: '5% annual rent escalation upon renewal',
        category: 'Escalation',
        severity: 'medium',
        explanation:
          'Monthly rent rises by 5% after 12 months (from ₹15,000 to ₹15,750/month, adding ₹9,000/year).',
        whyItMatters:
          'Plan for ₹15,750/month in Year 2 and confirm whether the deposit also needs to be topped up upon renewal.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'Upon renewal after 12 months, monthly rent shall escalate by 5% annually.',
            pageNumber: 1,
            section: '1. Rent, Deposit & Escalation',
          },
        ],
      },
      {
        id: 'rent-maintenance-split',
        title: 'Maintenance capped at ₹1,000 per minor incident for tenant',
        category: 'Maintenance & Repairs',
        severity: 'low',
        explanation:
          'Society maintenance is included in rent. Tenant handles utilities and minor repairs up to ₹1,000; landlord handles structural, roofing, concealed plumbing, and electrical wiring.',
        whyItMatters:
          'The ₹1,000 cap avoids large unexpected repair bills on an aging apartment.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'The Tenant is responsible for routine upkeep and minor repairs (such as bulbs, taps, and locks up to ₹1,000 per incident), while the Landlord is responsible for major structural, roofing, concealed plumbing, and electrical wiring repairs.',
            pageNumber: 1,
            section: '2. Utilities & Maintenance Responsibilities',
          },
        ],
      },
    ],
    verifier
  );

  const computedCosts = computeRentalCostProjection({
    currency: 'INR',
    financials,
    tenancy,
  });

  const charCount = DEMO_RENTAL_PAGES.reduce((acc, p) => acc + p.text.length, 0);

  return {
    documentType: 'rental',
    propertyLabel: 'Flat 4B, Maple Residency (Sample Demo)',
    landlordName: 'Rajesh Nair',
    tenantName: 'Ananya Rao',
    currency: 'INR',
    financials,
    tenancy,
    deposit,
    computedCosts,
    findings: verifiedFindings,
    missingInformation: [
      'Late-payment penalty or grace period after the 5th of the month.',
      'Exact pet policy and overnight guest/occupancy rules.',
      'Painting/deep-cleaning expectations at move-out.',
      'Dispute resolution forum or interest remedy if deposit refund is delayed past 30 days.',
    ],
    assumptions: [
      'SAMPLE ANALYSIS — Generated deterministically from a fictional rental agreement without calling the Gemini API.',
      'Upfront cash assumes security deposit (₹45,000) plus first month rent (₹15,000) = ₹60,000.',
      'Variable utilities (electricity, water, gas, broadband) are excluded from fixed rent projections.',
    ],
    ambiguities: [
      'The ₹1,000 minor-repair threshold does not state whether a ₹1,500 tap replacement is split (₹1,000 tenant / ₹500 landlord) or paid entirely by the landlord.',
      'No specific clause addresses whether society maintenance increases during the term are absorbed by the landlord.',
    ],
    questionsToAsk: [
      'If a minor repair costs ₹1,500, do I pay the first ₹1,000 or does the landlord cover the full invoice?',
      'Is there a grace period or late fee if rent is transferred a day after the 5th?',
      'Does the security deposit top up proportionally when rent escalates 5% in Year 2?',
      'Will you sign a dated move-in inventory checklist and photo record before handover?',
    ],
    itemsRequiringProfessionalReview: [
      'Confirm stamp duty, registration requirements, and tenant-landlord jurisdiction rules with a qualified local property lawyer.',
    ],
    analysisSource: 'demo',
    meta: {
      sourceType: 'demo',
      fileName: 'maple-residency-rental-sample.pdf (fictional demo)',
      pageCount: 2,
      characterCount: charCount,
      analyzedAt: 'Sample demo (offline deterministic fixture)',
      disclaimer:
        'Sample Analysis: Fictional residential rental agreement demonstrating FinePrint offline. Not legal advice.',
    },
    unverifiedFindings,
    verificationSummary: verifier.getSummary(),
  };
}

/** Secondary fictional rental agreement draft for demonstrating Agreement Comparison. */
export function buildSampleComparisonRentalB(): RentalAnalysis {
  const verifier = createEvidenceVerifier(
    [
      {
        pageNumber: 1,
        text: `Flat 4B, Maple Residency — Revised Draft B
Monthly rent: ₹16,000 (maintenance included). Security deposit: ₹60,000.
Lock-in: 9 months. Notice period: 1 month. Escalation: 7% annually.
Deposit refund deadline: 45 days. Standard wear-and-tear excluded; tenant pays painting deduction.`,
      },
    ],
    true
  );

  const financials: RentalFinancialTerms = {
    currency: 'INR',
    monthlyRentMinor: 1_600_000, // ₹16,000
    securityDepositMinor: 6_000_000, // ₹60,000
    advanceRentMinor: null,
    advanceRentMonths: null,
    monthlyMaintenanceMinor: 0,
    maintenanceIncludedInRent: true,
    annualEscalationPercent: 7,
    escalationSummary: '7% annual escalation upon renewal.',
    paymentDueDayOfMonth: 5,
    paymentDueSummary: '5th of each month.',
    latePaymentPenaltySummary: null,
    utilityResponsibilitiesSummary: 'Electricity, water, internet by tenant.',
    brokerageFeeMinor: null,
    otherUpfrontFeesMinor: null,
    additionalFeesSummary: null,
    evidence: [],
  };

  const tenancy: TenancyConditions = {
    startDateText: null,
    endDateText: null,
    agreementDurationMonths: 11,
    lockInMonths: 9,
    lockInSummary: '9-month mandatory lock-in.',
    noticePeriodMonths: 1,
    noticePeriodDays: null,
    noticeSummary: '1 month written notice.',
    renewalSummary: 'Renewable with 7% escalation.',
    terminationSummary: '1 month notice after 9-month lock-in.',
    earlyTerminationPenaltyMinor: null,
    earlyTerminationPenaltyMonths: null,
    sublettingSummary: 'Not permitted without consent.',
    occupancyAndGuestSummary: null,
    petPolicySummary: null,
    maintenanceResponsibilitiesSummary:
      'Society maintenance included; tenant pays all repairs under ₹2,500.',
    repairResponsibilitiesSummary: 'Minor repairs up to ₹2,500 by tenant.',
    paintingAndCleaningSummary: 'Tenant pays 1 month painting deduction upon exit.',
    paintingDeductionMinor: null,
    paintingDeductionMonths: 1,
    evidence: [],
  };

  const deposit: SecurityDepositTerms = {
    depositAmountMinor: 6_000_000,
    refundConditionsSummary: 'Refunded after inspection minus painting and actual damage.',
    permittedDeductions: ['Unpaid rent', 'Utilities', '1-month painting charge', 'Damage beyond wear and tear'],
    propertyDamageSummary: 'Actual repair costs.',
    inspectionRequirementsSummary: 'Joint inspection at handover.',
    refundDeadlineDays: 45,
    refundDeadlineSummary: '45 days after handover.',
    disputeResolutionSummary: null,
    evidence: [],
  };

  return {
    documentType: 'rental',
    propertyLabel: 'Flat 4B, Maple Residency — Revised Draft B (Sample)',
    landlordName: 'Rajesh Nair',
    tenantName: 'Ananya Rao',
    currency: 'INR',
    financials,
    tenancy,
    deposit,
    computedCosts: computeRentalCostProjection({ currency: 'INR', financials, tenancy }),
    findings: [],
    missingInformation: [],
    assumptions: ['SAMPLE DRAFT B — Fictional revised draft for side-by-side rental comparison.'],
    ambiguities: [],
    questionsToAsk: [],
    itemsRequiringProfessionalReview: [],
    analysisSource: 'demo',
    meta: {
      sourceType: 'demo',
      fileName: 'maple-residency-draft-b.pdf (fictional demo)',
      pageCount: 1,
      characterCount: 250,
      analyzedAt: 'Sample comparison fixture',
      disclaimer: 'Fictional Draft B for demonstrating Rental Agreement Comparison.',
    },
    unverifiedFindings: [],
    verificationSummary: verifier.getSummary(),
  };
}
