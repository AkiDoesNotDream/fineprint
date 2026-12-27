import type {
  Comparison,
  Field,
  Finding as ModuleFinding,
  Row,
} from '@/components/fineprint-ui/moduleTypes';
import { formatMinorCurrency, getMinorUnitFactor } from '@/lib/formatters';
import { simulateRentalExit } from '@/lib/rentalCalculator';
import { compareRentalAgreements } from '@/lib/rentalComparison';
import type { RentalAnalysis } from '@/types/rental';
import type { Finding } from '@/types/subscription';

const UNKNOWN = 'Not specified';

function fmtMoney(
  minor: number | null | undefined,
  currency: string | null | undefined
): string {
  if (minor === null || minor === undefined) return UNKNOWN;
  return formatMinorCurrency(minor, currency, { trimZeroFraction: true });
}

function mapFinding(f: Finding): ModuleFinding {
  const quote = f.evidence.length
    ? f.evidence.map((e) => e.quote).join('\n\n')
    : undefined;
  return {
    title: f.title,
    severity: f.severity,
    explanation: f.whyItMatters ? `${f.explanation} Why it matters: ${f.whyItMatters}` : f.explanation,
    quote,
    page: f.evidence[0]?.pageNumber,
    confidence: f.confidence,
  };
}

export interface RentalSimState {
  moveOutMonth: string;
  givesFullNotice: string; // 'Yes' | 'No'
  assumedDamage: string;
}

export const DEFAULT_RENTAL_SIM_STATE: RentalSimState = {
  moveOutMonth: '4',
  givesFullNotice: 'Yes',
  assumedDamage: '0',
};

export function mapRentalToModuleProps(
  a: RentalAnalysis | null,
  compareDraft: RentalAnalysis | null,
  sim: RentalSimState
): {
  sections: Record<string, Row[]>;
  findings: Record<string, ModuleFinding[]>;
  fields: Field[];
  results: Row[];
  comparison: Comparison | null;
} {
  if (!a) {
    return {
      sections: {},
      findings: {},
      fields: [],
      results: [],
      comparison: null,
    };
  }

  const f = a.financials;
  const t = a.tenancy;
  const d = a.deposit;
  const c = a.computedCosts;
  const factor = getMinorUnitFactor(a.currency);

  const sections: Record<string, Row[]> = {
    overview: [
      { label: 'Property', value: a.propertyLabel || UNKNOWN },
      { label: 'Landlord / Tenant', value: `${a.landlordName || UNKNOWN} / ${a.tenantName || UNKNOWN}` },
      {
        label: 'Status',
        value:
          a.analysisSource === 'demo'
            ? 'Sample Analysis (Demo Mode — fictional lease, no API key)'
            : `Complete (${a.verificationSummary.verifiedQuotes}/${a.verificationSummary.totalQuotesChecked} quotes verified verbatim)`,
      },
      { label: 'Monthly rent', value: fmtMoney(f.monthlyRentMinor, a.currency) },
      { label: 'Security deposit', value: fmtMoney(d.depositAmountMinor ?? f.securityDepositMinor, a.currency) },
      { label: 'Initial upfront cash required', value: fmtMoney(c?.initialUpfrontMinor, a.currency) },
      { label: 'Total 6-month rent & maintenance', value: fmtMoney(c?.totalSixMonthsRentAndMaintMinor, a.currency) },
      { label: 'Total 12-month rent & maintenance', value: fmtMoney(c?.totalTwelveMonthsRentAndMaintMinor, a.currency) },
      { label: 'Payment due date', value: f.paymentDueSummary || UNKNOWN },
      { label: 'Late payment penalty', value: f.latePaymentPenaltySummary || UNKNOWN },
    ],
    escalation: [
      {
        label: 'Annual escalation rate',
        value: f.annualEscalationPercent !== null ? `${f.annualEscalationPercent}% / year` : UNKNOWN,
      },
      { label: 'Escalation terms', value: f.escalationSummary || UNKNOWN },
      {
        label: 'Estimated Year 2 monthly rent',
        value: fmtMoney(c?.yearTwoMonthlyRentWithEscalationMinor, a.currency),
      },
      {
        label: 'Annual Year 2 escalation impact',
        value: fmtMoney(c?.yearTwoAnnualEscalationImpactMinor, a.currency),
      },
      {
        label: 'Estimated 24-month total',
        value: fmtMoney(c?.totalTwentyFourMonthsEstimatedMinor, a.currency),
      },
    ],
    maintenance: [
      { label: 'Maintenance charges', value: f.maintenanceIncludedInRent ? 'Included in rent' : fmtMoney(f.monthlyMaintenanceMinor, a.currency) },
      { label: 'Maintenance responsibilities', value: t.maintenanceResponsibilitiesSummary || UNKNOWN },
      { label: 'Repair responsibilities', value: t.repairResponsibilitiesSummary || UNKNOWN },
      { label: 'Utilities', value: f.utilityResponsibilitiesSummary || UNKNOWN },
      { label: 'Painting & cleaning', value: t.paintingAndCleaningSummary || UNKNOWN },
      { label: 'Subletting / Pets / Guests', value: [t.sublettingSummary, t.petPolicySummary, t.occupancyAndGuestSummary].filter(Boolean).join(' · ') || UNKNOWN },
    ],
    deposit: [
      { label: 'Deposit held', value: fmtMoney(d.depositAmountMinor ?? f.securityDepositMinor, a.currency) },
      { label: 'Refund deadline', value: d.refundDeadlineDays !== null ? `${d.refundDeadlineDays} days (${d.refundDeadlineSummary || 'after handover'})` : d.refundDeadlineSummary || UNKNOWN },
      { label: 'Refund conditions', value: d.refundConditionsSummary || UNKNOWN },
      { label: 'Permitted deductions', value: d.permittedDeductions.length ? d.permittedDeductions.join(', ') : UNKNOWN },
      { label: 'Property damage clauses', value: d.propertyDamageSummary || UNKNOWN },
      { label: 'Inspection requirements', value: d.inspectionRequirementsSummary || UNKNOWN },
      { label: 'Dispute resolution', value: d.disputeResolutionSummary || UNKNOWN },
    ],
  };

  const lockinFindings = a.findings.filter((x) => x.category === 'Lock-in & Notice');
  const riskFindings = a.findings.filter((x) => x.category !== 'Lock-in & Notice');

  const extraRiskItems: ModuleFinding[] = [];
  if (a.missingInformation.length) {
    extraRiskItems.push({
      title: 'Missing information to confirm before signing',
      severity: 'info',
      explanation: a.missingInformation.join(' • '),
      confidence: 'high',
    });
  }
  if (a.questionsToAsk.length) {
    extraRiskItems.push({
      title: 'Questions to ask the landlord',
      severity: 'info',
      explanation: a.questionsToAsk.join(' • '),
      confidence: 'high',
    });
  }
  if (a.itemsRequiringProfessionalReview.length) {
    extraRiskItems.push({
      title: 'Items requiring professional legal review',
      severity: 'medium',
      explanation: a.itemsRequiringProfessionalReview.join(' • '),
      confidence: 'high',
    });
  }

  const findings: Record<string, ModuleFinding[]> = {
    lockin: lockinFindings.map(mapFinding),
    risks: [...riskFindings.map(mapFinding), ...extraRiskItems],
  };

  const fields: Field[] = [
    { id: 'moveOutMonth', label: 'Planned move-out month (1–36)', type: 'number', value: sim.moveOutMonth },
    { id: 'givesFullNotice', label: 'Give full written notice?', type: 'select', value: sim.givesFullNotice, options: ['Yes', 'No'] },
    { id: 'assumedDamage', label: `Assumed documented damage (${a.currency || 'INR'})`, type: 'number', value: sim.assumedDamage },
  ];

  const exit = simulateRentalExit(a, {
    moveOutMonth: Math.max(1, Number.parseInt(sim.moveOutMonth, 10) || 1),
    givesFullNotice: sim.givesFullNotice === 'Yes',
    assumedDamageDeductionMinor: Math.max(
      0,
      Math.round((Number(sim.assumedDamage) || 0) * factor)
    ),
  });

  const results: Row[] = [
    { label: 'Outcome (estimated exposure)', value: exit.verdictTitle },
    { label: 'Explanation', value: exit.explanation },
    { label: `Rent paid through Month ${exit.moveOutMonth}`, value: fmtMoney(exit.rentPaidThroughMoveOutMinor, exit.currency) },
    { label: 'Remaining lock-in obligation', value: fmtMoney(exit.remainingLockInObligationMinor, exit.currency) },
    { label: 'Notice shortfall exposure', value: fmtMoney(exit.noticeObligationMinor, exit.currency) },
    { label: 'Total estimated exit deductions', value: fmtMoney(exit.totalEstimatedExitCostMinor, exit.currency) },
    { label: 'Estimated refundable deposit', value: fmtMoney(exit.estimatedRefundableDepositMinor, exit.currency) },
    { label: 'Estimated additional out-of-pocket', value: fmtMoney(exit.estimatedAdditionalOutOfPocketMinor, exit.currency) },
    { label: 'Basis note', value: exit.guaranteedVsEstimatedNote },
    ...(exit.uncertainties.length
      ? [{ label: 'Uncertainties', value: exit.uncertainties.join(' • ') }]
      : []),
  ];

  let comparison: Comparison | null = null;
  if (compareDraft) {
    const cmp = compareRentalAgreements(a, compareDraft);
    comparison = {
      names: [cmp.agreementALabel, cmp.agreementBLabel],
      rows: [
        { label: 'Summary', values: [cmp.summary, cmp.caveats[0] || ''] },
        ...cmp.rows.map((r) => ({
          label: r.label,
          values: [r.agreementAValue, r.agreementBValue] as [string, string],
        })),
      ],
    };
  }

  return { sections, findings, fields, results, comparison };
}
