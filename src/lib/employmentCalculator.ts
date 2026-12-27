import type {
  CompensationBreakdown,
  CompensationSummary,
  EmploymentAnalysis,
  EmploymentWhatIfResult,
  EmploymentWhatIfScenario,
  TakeHomeAssumptions,
  TakeHomeEstimate,
} from '../types/employment.js';
import { formatMinorCurrency } from './formatters.js';

function addOptional(...values: Array<number | null | undefined>): number {
  let total = 0;
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      total += Math.round(v);
    }
  }
  return total;
}

function hasAnyNumber(...values: Array<number | null | undefined>): boolean {
  return values.some((v) => typeof v === 'number' && Number.isFinite(v));
}

/**
 * Deterministic compensation breakdown calculator.
 * Never confuses headline CTC with guaranteed cash compensation.
 * Uses strictly integer minor currency units.
 */
export function computeCompensationSummary(
  comp: CompensationBreakdown
): CompensationSummary | null {
  const currency = comp.currency?.trim().toUpperCase() || null;
  if (!currency) return null;

  const headline = comp.headlineCtcAnnualMinor;
  const fixedAnnual = comp.fixedAnnualMinor;
  const variableAnnual = hasAnyNumber(comp.variableAnnualMinor, comp.performanceBonusAnnualMinor)
    ? addOptional(comp.variableAnnualMinor, comp.performanceBonusAnnualMinor)
    : null;
  const oneTimeBonuses = addOptional(comp.joiningBonusMinor, comp.retentionBonusMinor);

  const hasBenefits = hasAnyNumber(
    comp.employerPfAnnualMinor,
    comp.gratuityAnnualMinor,
    comp.insuranceAndBenefitsAnnualMinor
  );
  const employerBenefits = hasBenefits
    ? addOptional(
        comp.employerPfAnnualMinor,
        comp.gratuityAnnualMinor,
        comp.insuranceAndBenefitsAnnualMinor
      )
    : null;

  // Guaranteed cash compensation is strictly fixed annual cash pay — never CTC, never variable, never joining bonus.
  const guaranteedCashAnnual = fixedAnnual;
  const guaranteedCashMonthly =
    guaranteedCashAnnual !== null ? Math.round(guaranteedCashAnnual / 12) : null;
  const fixedMonthlyGross =
    comp.monthlyGrossStatedMinor !== null
      ? Math.round(comp.monthlyGrossStatedMinor)
      : guaranteedCashMonthly;
  const variableMonthlyAverage =
    variableAnnual !== null ? Math.round(variableAnnual / 12) : null;

  const assumptions: string[] = [
    'Monthly fixed and variable equivalents divide annual figures by 12 using integer minor currency units.',
  ];
  const uncertainties: string[] = [];

  if (variableAnnual !== null && variableAnnual > 0) {
    assumptions.push(
      'Variable pay and performance bonuses are treated as conditional compensation, not guaranteed cash.'
    );
  }
  if (oneTimeBonuses > 0) {
    assumptions.push(
      'Joining and retention bonuses are separated from ongoing annual fixed pay and may carry repayment/clawback rules.'
    );
  }
  if (employerBenefits !== null && employerBenefits > 0) {
    assumptions.push(
      'Employer PF, gratuity, insurance, and bundled employer contributions are treated as non-take-home benefits/statutory contributions.'
    );
  }

  let unallocatedGap: number | null = null;
  let reconciliationNote = 'Compensation figures extracted directly from the provided offer.';

  if (headline !== null && fixedAnnual !== null) {
    const accounted = addOptional(
      fixedAnnual,
      variableAnnual,
      oneTimeBonuses,
      employerBenefits
    );
    unallocatedGap = headline - accounted;
    if (unallocatedGap === 0) {
      reconciliationNote =
        'Fixed pay, conditional compensation, bonuses, and employer contributions reconcile exactly to headline CTC.';
    } else if (unallocatedGap > 0) {
      reconciliationNote = `${formatMinorCurrency(unallocatedGap, currency, { trimZeroFraction: true })} of headline CTC is not itemized in the provided breakup.`;
      uncertainties.push(
        `${formatMinorCurrency(unallocatedGap, currency, { trimZeroFraction: true })} gap between advertised CTC and itemized components — request a complete annexure.`
      );
    } else {
      reconciliationNote = `Itemized components exceed headline CTC by ${formatMinorCurrency(Math.abs(unallocatedGap), currency, { trimZeroFraction: true })} (for example, a multi-year bonus or optional benefit may be listed separately).`;
      uncertainties.push(
        'Itemized components exceed advertised CTC; verify whether employer PF, gratuity, or one-time bonuses are double-counted or excluded from CTC.'
      );
    }
  } else if (headline !== null && fixedAnnual === null) {
    uncertainties.push(
      'Headline CTC is stated without a fixed cash breakup. FinePrint does NOT treat headline CTC as guaranteed cash compensation.'
    );
    reconciliationNote =
      'Headline CTC is present, but fixed annual compensation is missing from the provided document.';
  } else {
    uncertainties.push(
      'Headline CTC is not specified; review individual line items and request a full CTC breakup before accepting.'
    );
  }

  if (comp.statedDeductionsMonthlyMinor === null) {
    uncertainties.push(
      'Monthly statutory/employee deductions (employee PF, professional tax, income tax/TDS) are not itemized; take-home pay requires explicit user assumptions.'
    );
  }

  return {
    currency,
    headlineCtcAnnualMinor: headline,
    guaranteedCashAnnualMinor: guaranteedCashAnnual,
    guaranteedCashMonthlyMinor: guaranteedCashMonthly,
    fixedAnnualMinor: fixedAnnual,
    fixedMonthlyGrossMinor: fixedMonthlyGross,
    variableAnnualMinor: variableAnnual,
    variableMonthlyAverageMinor: variableMonthlyAverage,
    conditionalBonusesOneTimeMinor: oneTimeBonuses,
    employerBenefitsAndContribAnnualMinor: employerBenefits,
    unallocatedCtcGapMinor: unallocatedGap,
    reconciliationNote,
    assumptions,
    uncertainties,
  };
}

/**
 * User-driven take-home estimator.
 * Never invents statutory deductions or claims an exact take-home from incomplete CTC info.
 */
export function estimateMonthlyTakeHome(
  comp: CompensationBreakdown,
  assumptions: TakeHomeAssumptions
): TakeHomeEstimate {
  const currency = comp.currency?.trim().toUpperCase() || null;
  const fixedMonthlyGross =
    comp.monthlyGrossStatedMinor !== null
      ? Math.round(comp.monthlyGrossStatedMinor)
      : comp.fixedAnnualMinor !== null
        ? Math.round(comp.fixedAnnualMinor / 12)
        : null;

  const missingInputs: string[] = [];
  if (!currency || fixedMonthlyGross === null) {
    missingInputs.push(
      'Fixed monthly gross salary (or annual fixed compensation) is missing from the offer.'
    );
    return {
      calculable: false,
      currency,
      monthlyFixedGrossMinor: null,
      monthlyEmployeePfMinor: null,
      monthlyProfessionalTaxMinor: null,
      monthlyIncomeTaxMinor: null,
      monthlyOtherDeductionsMinor: null,
      estimatedMonthlyTakeHomeMinor: null,
      disclaimer:
        'Take-home cannot be estimated without a stated fixed cash salary. Do not treat headline CTC as monthly take-home.',
      assumptionsUsed: [],
      missingInputs,
    };
  }

  const assumptionsUsed: string[] = [];
  let monthlyPf = 0;
  if (assumptions.includeEmployeePf) {
    if (assumptions.employeePfAnnualMinor !== null && assumptions.employeePfAnnualMinor >= 0) {
      monthlyPf = Math.round(assumptions.employeePfAnnualMinor / 12);
      assumptionsUsed.push(
        `Employee PF: ${formatMinorCurrency(monthlyPf, currency)}/mo (entered/matched from annual assumption).`
      );
    } else {
      missingInputs.push(
        'Employee PF contribution is not specified; enter an amount or disable PF matching.'
      );
    }
  } else {
    assumptionsUsed.push('Employee PF excluded by user assumption (₹0/mo).');
  }

  const monthlyPt = Math.max(0, Math.round(assumptions.professionalTaxMonthlyMinor));
  assumptionsUsed.push(
    `Professional tax: ${formatMinorCurrency(monthlyPt, currency)}/mo (user-supplied assumption; varies by state/jurisdiction).`
  );

  let monthlyTax = 0;
  if (assumptions.incomeTaxAnnualMinor !== null && assumptions.incomeTaxAnnualMinor >= 0) {
    monthlyTax = Math.round(assumptions.incomeTaxAnnualMinor / 12);
    assumptionsUsed.push(
      `Estimated income tax / TDS: ${formatMinorCurrency(monthlyTax, currency)}/mo (${assumptions.taxRegimeLabel} — user-supplied annual estimate).`
    );
  } else {
    missingInputs.push(
      'Annual income tax estimate is not provided (TDS depends on tax regime, declarations, and deductions).'
    );
  }

  const monthlyOther = Math.max(0, Math.round(assumptions.otherMonthlyDeductionsMinor));
  if (monthlyOther > 0) {
    assumptionsUsed.push(
      `Other monthly deductions: ${formatMinorCurrency(monthlyOther, currency)}/mo (user-supplied).`
    );
  }

  const net = Math.max(0, fixedMonthlyGross - monthlyPf - monthlyPt - monthlyTax - monthlyOther);

  return {
    calculable: true,
    currency,
    monthlyFixedGrossMinor: fixedMonthlyGross,
    monthlyEmployeePfMinor: monthlyPf,
    monthlyProfessionalTaxMinor: monthlyPt,
    monthlyIncomeTaxMinor: monthlyTax,
    monthlyOtherDeductionsMinor: monthlyOther,
    estimatedMonthlyTakeHomeMinor: net,
    disclaimer:
      'Indicative estimate only based on your entered assumptions — NOT a payroll guarantee or tax advice. Variable pay, joining bonuses, and employer contributions are excluded.',
    assumptionsUsed,
    missingInputs,
  };
}

function parseIsoDayUtc(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const ms = Date.UTC(year, month, day);
  if (!Number.isFinite(ms)) return null;
  return Math.floor(ms / 86_400_000);
}

/**
 * Deterministic employment exit / what-if simulator.
 * Evaluates probation status, bond penalty, joining-bonus clawback, training recovery,
 * and unserved notice buyout strictly from extracted clauses.
 */
export function simulateEmploymentExit(
  analysis: EmploymentAnalysis,
  scenario: EmploymentWhatIfScenario
): EmploymentWhatIfResult {
  const currency =
    analysis.currency?.trim().toUpperCase() ||
    analysis.compensation.currency?.trim().toUpperCase() ||
    null;

  const joinEpochDay = parseIsoDayUtc(scenario.joiningDate);
  const resignEpochDay = parseIsoDayUtc(scenario.resignationDate);

  const tenureDays =
    joinEpochDay !== null && resignEpochDay !== null
      ? Math.max(0, resignEpochDay - joinEpochDay)
      : 0;
  const tenureMonthsApprox = Math.round((tenureDays / 30) * 10) / 10;

  const o = analysis.obligations;
  const c = analysis.compensation;
  const notes: string[] = [];
  const uncertainties: string[] = [];

  if (joinEpochDay === null || resignEpochDay === null || resignEpochDay < joinEpochDay) {
    return {
      tenureDays: 0,
      tenureMonthsApprox: 0,
      inProbation: null,
      bondActive: null,
      joiningBonusClawbackActive: null,
      requiredNoticeDays: o.noticePeriodDays,
      noticeDaysServedAssumption: null,
      estimatedEarnedFixedMinor: null,
      estimatedClawbackMinor: null,
      estimatedBondPenaltyMinor: null,
      estimatedTrainingRecoveryMinor: null,
      estimatedNoticeBuyoutMinor: null,
      estimatedTotalExitLiabilityMinor: null,
      currency,
      verdictTitle: 'Select a valid joining and resignation date',
      explanation: 'Resignation date must be on or after the joining date.',
      notes: [],
      uncertainties: ['Date range invalid.'],
      basis: 'uncertain',
    };
  }

  const inProbation =
    o.probationPeriodDays !== null ? tenureDays < o.probationPeriodDays : null;
  if (inProbation === true) {
    notes.push(
      `Resigning on Day ${tenureDays} falls inside the stated ${o.probationPeriodDays}-day probation period.`
    );
  } else if (inProbation === false) {
    notes.push(
      `Resigning after ${tenureDays} days is beyond the stated ${o.probationPeriodDays}-day probation period.`
    );
  }

  const requiredNoticeDays =
    inProbation === true && o.noticePeriodProbationDays !== null
      ? o.noticePeriodProbationDays
      : o.noticePeriodDays;

  if (requiredNoticeDays === null) {
    uncertainties.push(
      'Notice period duration is not specified; potential notice buyout cannot be calculated.'
    );
  }

  // Earned fixed cash over tenure (using simple 365-day proration)
  const estimatedEarnedFixed =
    c.fixedAnnualMinor !== null
      ? Math.round((c.fixedAnnualMinor * tenureDays) / 365)
      : null;

  // Joining bonus clawback
  let clawbackActive: boolean | null = null;
  let estimatedClawback: number | null = 0;
  if (c.joiningBonusMinor !== null && c.joiningBonusMinor > 0) {
    if (o.joiningBonusRepaymentDays !== null) {
      clawbackActive = tenureDays < o.joiningBonusRepaymentDays;
      estimatedClawback = clawbackActive ? Math.round(c.joiningBonusMinor) : 0;
      if (clawbackActive) {
        notes.push(
          `Resigning within ${o.joiningBonusRepaymentDays} days triggers the stated joining-bonus repayment clause (${formatMinorCurrency(c.joiningBonusMinor, currency, { trimZeroFraction: true })}).`
        );
      } else {
        notes.push(
          `Tenure of ${tenureDays} days exceeds the ${o.joiningBonusRepaymentDays}-day joining-bonus repayment window.`
        );
      }
    } else {
      clawbackActive = null;
      estimatedClawback = null;
      uncertainties.push(
        'Joining bonus exists, but its repayment window/conditions are not clearly specified.'
      );
    }
  }

  // Service bond penalty
  let bondActive: boolean | null = null;
  let estimatedBondPenalty: number | null = 0;
  if (o.serviceBondDurationDays !== null && o.serviceBondDurationDays > 0) {
    bondActive = tenureDays < o.serviceBondDurationDays;
    if (bondActive) {
      if (
        o.serviceBondPenaltyMinor !== null &&
        (!o.serviceBondPenaltyCurrency || o.serviceBondPenaltyCurrency === currency)
      ) {
        estimatedBondPenalty = Math.round(o.serviceBondPenaltyMinor);
        notes.push(
          `Resigning inside the ${o.serviceBondDurationDays}-day service bond period exposes you to a stated bond amount of ${formatMinorCurrency(estimatedBondPenalty, currency, { trimZeroFraction: true })}.`
        );
      } else {
        estimatedBondPenalty = null;
        uncertainties.push(
          'Service bond is active for this resignation date, but the exact penalty amount is missing or in another currency.'
        );
      }
    }
  }

  // Training cost recovery
  let estimatedTrainingRecovery: number | null = 0;
  if (o.trainingCostRecoveryMinor !== null && o.trainingCostRecoveryMinor > 0) {
    if (bondActive === true || inProbation === true) {
      estimatedTrainingRecovery = Math.round(o.trainingCostRecoveryMinor);
      notes.push(
        `Stated training-cost recovery cap: ${formatMinorCurrency(estimatedTrainingRecovery, currency, { trimZeroFraction: true })}.`
      );
    } else if (bondActive === null) {
      estimatedTrainingRecovery = null;
      uncertainties.push(
        'Training cost recovery clause exists, but applicability window is not clearly specified.'
      );
    }
  }

  // Notice buyout estimate if user does not serve full notice
  let estimatedNoticeBuyout: number | null = 0;
  if (!scenario.servesFullNotice) {
    if (requiredNoticeDays !== null && c.fixedAnnualMinor !== null) {
      estimatedNoticeBuyout = Math.round(
        (c.fixedAnnualMinor * requiredNoticeDays) / 365
      );
      notes.push(
        `If notice buyout applies instead of serving ${requiredNoticeDays} days, prorated fixed-pay equivalent is roughly ${formatMinorCurrency(estimatedNoticeBuyout, currency, { trimZeroFraction: true })} (confirm whether buyout uses basic pay or gross fixed pay).`
      );
    } else {
      estimatedNoticeBuyout = null;
      uncertainties.push(
        'Notice buyout cannot be estimated because notice duration or fixed compensation is missing.'
      );
    }
  }

  const parts = [
    estimatedClawback,
    estimatedBondPenalty,
    estimatedTrainingRecovery,
    estimatedNoticeBuyout,
  ];
  const anyUnknown = parts.some((p) => p === null);
  const totalLiability = parts.reduce<number>(
    (acc, p) => acc + (p ?? 0),
    0
  );

  const verdictTitle =
    totalLiability > 0
      ? `Estimated exit exposure: ${formatMinorCurrency(totalLiability, currency, { trimZeroFraction: true })}`
      : anyUnknown
        ? 'Exit obligations uncertain — check missing terms'
        : 'No stated repayment or penalty triggered';

  const explanation = anyUnknown
    ? 'One or more financial consequences cannot be calculated exactly from the extracted text. Review the uncertainties below before deciding.'
    : totalLiability > 0
      ? `Resigning after ${tenureDays} days (~${tenureMonthsApprox} months) triggers the stated repayment/notice exposure itemized below. Confirm actual settlement rules with HR or a qualified legal advisor.`
      : `Based strictly on the extracted offer clauses, resigning after ${tenureDays} days (~${tenureMonthsApprox} months)${scenario.servesFullNotice ? ' and serving full notice' : ''} does not trigger any stated bonus clawback or bond amount.`;

  if (clawbackActive || bondActive) {
    uncertainties.push(
      'Whether a specific repayment or bond clause is legally enforceable depends on jurisdiction and facts; seek qualified legal advice rather than relying on this estimate.'
    );
  }

  return {
    tenureDays,
    tenureMonthsApprox,
    inProbation,
    bondActive,
    joiningBonusClawbackActive: clawbackActive,
    requiredNoticeDays,
    noticeDaysServedAssumption: scenario.servesFullNotice ? requiredNoticeDays : 0,
    estimatedEarnedFixedMinor: estimatedEarnedFixed,
    estimatedClawbackMinor: estimatedClawback,
    estimatedBondPenaltyMinor: estimatedBondPenalty,
    estimatedTrainingRecoveryMinor: estimatedTrainingRecovery,
    estimatedNoticeBuyoutMinor: estimatedNoticeBuyout,
    estimatedTotalExitLiabilityMinor: anyUnknown && totalLiability === 0 ? null : totalLiability,
    currency,
    verdictTitle,
    explanation,
    notes,
    uncertainties,
    basis: anyUnknown ? 'uncertain' : 'calculated',
  };
}
