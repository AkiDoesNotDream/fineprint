import type {
  Comparison,
  Field,
  Finding as ModuleFinding,
  Row,
} from '@/components/fineprint-ui/moduleTypes';
import {
  estimateMonthlyTakeHome,
  simulateEmploymentExit,
} from '@/lib/employmentCalculator';
import { compareEmploymentOffers } from '@/lib/employmentComparison';
import { formatMinorCurrency, getMinorUnitFactor } from '@/lib/formatters';
import type { EmploymentAnalysis } from '@/types/employment';
import type { Finding } from '@/types/subscription';

const UNKNOWN = 'Not specified';

function fmtMoney(
  minor: number | null | undefined,
  currency: string | null | undefined
): string {
  if (minor === null || minor === undefined) return UNKNOWN;
  return formatMinorCurrency(minor, currency, { trimZeroFraction: true });
}

function fmtDays(days: number | null | undefined): string {
  if (days === null || days === undefined) return UNKNOWN;
  return `${days} day${days === 1 ? '' : 's'}`;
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

export interface EmploymentSimState {
  joiningDate: string;
  resignationDate: string;
  servesNotice: string; // 'Yes' | 'No'
  includePf: string; // 'Yes' | 'No'
  employeePfAnnual: string;
  professionalTaxMonthly: string;
  incomeTaxAnnual: string;
  otherDeductionsMonthly: string;
}

export const DEFAULT_EMPLOYMENT_SIM_STATE: EmploymentSimState = {
  joiningDate: '2026-06-01',
  resignationDate: '2026-07-31',
  servesNotice: 'Yes',
  includePf: 'Yes',
  employeePfAnnual: '21600',
  professionalTaxMonthly: '200',
  incomeTaxAnnual: '0',
  otherDeductionsMonthly: '0',
};

export function mapEmploymentToModuleProps(
  a: EmploymentAnalysis | null,
  compareOffer: EmploymentAnalysis | null,
  sim: EmploymentSimState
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

  const comp = a.computedCompensation;
  const c = a.compensation;
  const o = a.obligations;
  const factor = getMinorUnitFactor(a.currency);

  const takeHome = estimateMonthlyTakeHome(c, {
    includeEmployeePf: sim.includePf === 'Yes',
    employeePfAnnualMinor:
      sim.employeePfAnnual.trim() === ''
        ? null
        : Math.max(0, Math.round(Number(sim.employeePfAnnual) * factor)),
    professionalTaxMonthlyMinor: Math.max(
      0,
      Math.round((Number(sim.professionalTaxMonthly) || 0) * factor)
    ),
    incomeTaxAnnualMinor:
      sim.incomeTaxAnnual.trim() === ''
        ? null
        : Math.max(0, Math.round(Number(sim.incomeTaxAnnual) * factor)),
    otherMonthlyDeductionsMinor: Math.max(
      0,
      Math.round((Number(sim.otherDeductionsMonthly) || 0) * factor)
    ),
    taxRegimeLabel: 'User assumption',
  });

  const sections: Record<string, Row[]> = {
    overview: [
      { label: 'Company', value: a.companyName || UNKNOWN },
      { label: 'Role', value: a.roleTitle || UNKNOWN },
      { label: 'Currency', value: a.currency || UNKNOWN },
      {
        label: 'Status',
        value:
          a.analysisSource === 'demo'
            ? 'Sample Analysis (Demo Mode — fictional offer, no API key)'
            : `Complete (${a.verificationSummary.verifiedQuotes}/${a.verificationSummary.totalQuotesChecked} quotes verified verbatim)`,
      },
      { label: 'Work location', value: o.workLocationSummary || UNKNOWN },
      { label: 'Working hours', value: o.workingHoursSummary || UNKNOWN },
      { label: 'Leave policy', value: o.leaveConditionsSummary || UNKNOWN },
    ],
    ctc: [
      { label: 'Headline advertised CTC (annual)', value: fmtMoney(c.headlineCtcAnnualMinor, a.currency) },
      { label: 'Fixed annual cash', value: fmtMoney(c.fixedAnnualMinor, a.currency) },
      { label: 'Variable / performance pay', value: fmtMoney(comp?.variableAnnualMinor, a.currency) },
      { label: 'Joining bonus (one-time)', value: fmtMoney(c.joiningBonusMinor, a.currency) },
      { label: 'Retention bonus', value: fmtMoney(c.retentionBonusMinor, a.currency) },
      { label: 'Employer benefits & contributions', value: fmtMoney(comp?.employerBenefitsAndContribAnnualMinor, a.currency) },
      { label: 'Reconciliation', value: comp?.reconciliationNote || UNKNOWN },
    ],
    guaranteed: [
      { label: 'Guaranteed annual cash (fixed)', value: fmtMoney(comp?.guaranteedCashAnnualMinor, a.currency) },
      { label: 'Monthly fixed gross (before deductions)', value: fmtMoney(comp?.fixedMonthlyGrossMinor, a.currency) },
    ],
    conditional: [
      { label: 'Variable pay (annual)', value: fmtMoney(c.variableAnnualMinor, a.currency) },
      { label: 'Performance bonus (annual)', value: fmtMoney(c.performanceBonusAnnualMinor, a.currency) },
      { label: 'Monthly variable average (not guaranteed)', value: fmtMoney(comp?.variableMonthlyAverageMinor, a.currency) },
      { label: 'One-time conditional bonuses', value: fmtMoney(comp?.conditionalBonusesOneTimeMinor, a.currency) },
    ],
    noncash: [
      { label: 'Employer PF (annual)', value: fmtMoney(c.employerPfAnnualMinor, a.currency) },
      { label: 'Gratuity (annual)', value: fmtMoney(c.gratuityAnnualMinor, a.currency) },
      { label: 'Insurance & other benefits (annual)', value: fmtMoney(c.insuranceAndBenefitsAnnualMinor, a.currency) },
      { label: 'Combined benefits & contributions', value: fmtMoney(comp?.employerBenefitsAndContribAnnualMinor, a.currency) },
    ],
    bonuses: [
      { label: 'Joining bonus', value: fmtMoney(c.joiningBonusMinor, a.currency) },
      { label: 'Joining bonus repayment window', value: fmtDays(o.joiningBonusRepaymentDays) },
      { label: 'Repayment conditions', value: o.joiningBonusRepaymentSummary || UNKNOWN },
      { label: 'Retention bonus conditions', value: o.retentionBonusConditions || UNKNOWN },
    ],
    monthly: [
      { label: 'Monthly fixed gross', value: fmtMoney(takeHome.monthlyFixedGrossMinor, takeHome.currency) },
      { label: 'Assumed employee PF / month', value: fmtMoney(takeHome.monthlyEmployeePfMinor, takeHome.currency) },
      { label: 'Assumed professional tax / month', value: fmtMoney(takeHome.monthlyProfessionalTaxMinor, takeHome.currency) },
      { label: 'Assumed income tax (TDS) / month', value: fmtMoney(takeHome.monthlyIncomeTaxMinor, takeHome.currency) },
      { label: 'Other deductions / month', value: fmtMoney(takeHome.monthlyOtherDeductionsMinor, takeHome.currency) },
      {
        label: 'Estimated monthly take-home (assumption-driven)',
        value: takeHome.calculable
          ? fmtMoney(takeHome.estimatedMonthlyTakeHomeMinor, takeHome.currency)
          : 'Cannot calculate without fixed salary',
      },
    ],
  };

  const noticeFindings = a.findings.filter(
    (f) => f.category === 'Probation' || f.category === 'Notice Period'
  );
  const bondFindings = a.findings.filter(
    (f) => f.category === 'Bond & Repayment' || f.category === 'Variable & Bonus'
  );
  const riskFindings = a.findings.filter(
    (f) => !noticeFindings.includes(f) && !bondFindings.includes(f)
  );

  // Surface missing info & professional-review reminders inside Risks cleanly
  const extraRiskItems: ModuleFinding[] = [];
  if (a.missingInformation.length) {
    extraRiskItems.push({
      title: 'Missing information to confirm before accepting',
      severity: 'info',
      explanation: a.missingInformation.join(' • '),
      confidence: 'high',
    });
  }
  if (a.questionsToAsk.length) {
    extraRiskItems.push({
      title: 'Questions to ask HR',
      severity: 'info',
      explanation: a.questionsToAsk.join(' • '),
      confidence: 'high',
    });
  }
  if (a.itemsRequiringProfessionalReview.length) {
    extraRiskItems.push({
      title: 'Items requiring legal or tax review',
      severity: 'medium',
      explanation: a.itemsRequiringProfessionalReview.join(' • '),
      confidence: 'high',
    });
  }

  const findings: Record<string, ModuleFinding[]> = {
    notice: noticeFindings.map(mapFinding),
    bond: bondFindings.map(mapFinding),
    risks: [...riskFindings.map(mapFinding), ...extraRiskItems],
  };

  const fields: Field[] = [
    { id: 'joiningDate', label: 'Joining date', type: 'date', value: sim.joiningDate },
    { id: 'resignationDate', label: 'Planned resignation date', type: 'date', value: sim.resignationDate },
    { id: 'servesNotice', label: 'Serve full notice period?', type: 'select', value: sim.servesNotice, options: ['Yes', 'No'] },
    { id: 'includePf', label: 'Include employee PF assumption?', type: 'select', value: sim.includePf, options: ['Yes', 'No'] },
    { id: 'employeePfAnnual', label: `Assumed employee PF / year (${a.currency || 'INR'})`, type: 'number', value: sim.employeePfAnnual },
    { id: 'professionalTaxMonthly', label: 'Assumed professional tax / month', type: 'number', value: sim.professionalTaxMonthly },
    { id: 'incomeTaxAnnual', label: 'Assumed income tax (TDS) / year', type: 'number', value: sim.incomeTaxAnnual },
    { id: 'otherDeductionsMonthly', label: 'Other monthly deductions', type: 'number', value: sim.otherDeductionsMonthly },
  ];

  const whatIf = simulateEmploymentExit(a, {
    joiningDate: sim.joiningDate,
    resignationDate: sim.resignationDate,
    servesFullNotice: sim.servesNotice === 'Yes',
  });

  const results: Row[] = [
    { label: 'Outcome', value: whatIf.verdictTitle },
    { label: 'Explanation', value: whatIf.explanation },
    { label: 'Tenure', value: `${whatIf.tenureDays} days (~${whatIf.tenureMonthsApprox} months)` },
    { label: 'In probation?', value: whatIf.inProbation === null ? 'Unknown' : whatIf.inProbation ? 'Yes' : 'No' },
    { label: 'Joining bonus clawback', value: fmtMoney(whatIf.estimatedClawbackMinor, whatIf.currency) },
    { label: 'Bond / training recovery', value: fmtMoney((whatIf.estimatedBondPenaltyMinor ?? 0) + (whatIf.estimatedTrainingRecoveryMinor ?? 0), whatIf.currency) },
    { label: 'Notice buyout estimate', value: fmtMoney(whatIf.estimatedNoticeBuyoutMinor, whatIf.currency) },
    { label: 'Total estimated exit liability', value: fmtMoney(whatIf.estimatedTotalExitLiabilityMinor, whatIf.currency) },
    ...(whatIf.uncertainties.length
      ? [{ label: 'Uncertainties & caveats', value: whatIf.uncertainties.join(' • ') }]
      : []),
  ];

  let comparison: Comparison | null = null;
  if (compareOffer) {
    const cmp = compareEmploymentOffers(a, compareOffer);
    comparison = {
      names: [cmp.offerALabel, cmp.offerBLabel],
      rows: [
        { label: 'Guaranteed-cash verdict', values: [cmp.summary, cmp.caveats[0] || ''] },
        ...cmp.rows.map((r) => ({
          label: r.label,
          values: [r.offerAValue, r.offerBValue] as [string, string],
        })),
      ],
    };
  }

  return { sections, findings, fields, results, comparison };
}
