import type {
  RentalAnalysis,
  RentalCostProjection,
  RentalExitResult,
  RentalExitScenario,
} from '../types/rental.js';
import { formatMinorCurrency } from './formatters.js';

/**
 * Deterministic rental cost calculator.
 * Uses strictly integer minor currency units.
 */
export function computeRentalCostProjection(
  analysis: Pick<RentalAnalysis, 'currency' | 'financials' | 'tenancy'>
): RentalCostProjection | null {
  const currency =
    analysis.currency?.trim().toUpperCase() ||
    analysis.financials.currency?.trim().toUpperCase() ||
    null;
  const f = analysis.financials;

  if (!currency || f.monthlyRentMinor === null || f.monthlyRentMinor < 0) {
    return null;
  }

  const monthlyRent = Math.round(f.monthlyRentMinor);
  const monthlyMaint =
    f.maintenanceIncludedInRent === true
      ? 0
      : Math.max(0, Math.round(f.monthlyMaintenanceMinor ?? 0));
  const totalMonthly = monthlyRent + monthlyMaint;

  const upfrontBreakdown: { label: string; amountMinor: number }[] = [];
  if (f.securityDepositMinor !== null && f.securityDepositMinor > 0) {
    upfrontBreakdown.push({
      label: 'Refundable security deposit',
      amountMinor: Math.round(f.securityDepositMinor),
    });
  }
  if (f.advanceRentMinor !== null && f.advanceRentMinor > 0) {
    upfrontBreakdown.push({
      label: f.advanceRentMonths
        ? `Advance rent (${f.advanceRentMonths} month${f.advanceRentMonths > 1 ? 's' : ''})`
        : 'Advance rent',
      amountMinor: Math.round(f.advanceRentMinor),
    });
  } else {
    upfrontBreakdown.push({
      label: 'First month rent (day 1 move-in assumption)',
      amountMinor: monthlyRent,
    });
  }
  if (monthlyMaint > 0) {
    upfrontBreakdown.push({
      label: 'First month maintenance',
      amountMinor: monthlyMaint,
    });
  }
  if (f.brokerageFeeMinor !== null && f.brokerageFeeMinor > 0) {
    upfrontBreakdown.push({
      label: 'Brokerage / agency fee',
      amountMinor: Math.round(f.brokerageFeeMinor),
    });
  }
  if (f.otherUpfrontFeesMinor !== null && f.otherUpfrontFeesMinor > 0) {
    upfrontBreakdown.push({
      label: 'Other upfront fees',
      amountMinor: Math.round(f.otherUpfrontFeesMinor),
    });
  }

  const initialUpfrontMinor = upfrontBreakdown.reduce(
    (acc, item) => acc + item.amountMinor,
    0
  );

  const total6 = totalMonthly * 6;
  const total12 = totalMonthly * 12;

  let yearTwoMonthlyRent: number | null = null;
  let yearTwoImpact: number | null = null;
  let total24: number | null = null;

  if (f.annualEscalationPercent !== null && f.annualEscalationPercent >= 0) {
    yearTwoMonthlyRent = Math.round(
      (monthlyRent * (100 + f.annualEscalationPercent)) / 100
    );
    yearTwoImpact = (yearTwoMonthlyRent - monthlyRent) * 12;
    total24 = total12 + (yearTwoMonthlyRent + monthlyMaint) * 12;
  }

  const assumptions: string[] = [
    'Monthly housing cost sums base rent plus separately billed maintenance (if itemized).',
  ];
  const uncertainties: string[] = [
    'Variable utilities (electricity, water, gas, broadband) are excluded unless quoted as fixed amounts.',
  ];

  if (f.advanceRentMinor === null) {
    assumptions.push(
      'Assumes 1 month of rent is paid at move-in alongside the security deposit.'
    );
  }
  if (f.annualEscalationPercent === null) {
    uncertainties.push(
      'No annual rent escalation percentage is specified; 24-month escalated rent is not projected.'
    );
  } else {
    assumptions.push(
      `Year 2 escalation applies ${f.annualEscalationPercent}% to base monthly rent only (maintenance kept flat).`
    );
  }
  if (f.securityDepositMinor === null) {
    uncertainties.push('Security deposit amount is not specified.');
  }

  return {
    currency,
    monthlyRentMinor: monthlyRent,
    monthlyMaintenanceMinor: monthlyMaint,
    totalMonthlyHousingMinor: totalMonthly,
    initialUpfrontMinor,
    initialUpfrontBreakdown: upfrontBreakdown,
    totalSixMonthsRentAndMaintMinor: total6,
    totalTwelveMonthsRentAndMaintMinor: total12,
    yearTwoMonthlyRentWithEscalationMinor: yearTwoMonthlyRent,
    yearTwoAnnualEscalationImpactMinor: yearTwoImpact,
    totalTwentyFourMonthsEstimatedMinor: total24,
    assumptions,
    uncertainties,
  };
}

/**
 * Deterministic rental exit / early move-out simulator.
 * Distinguishes contractual estimated exposure from guaranteed payable or refundable figures.
 */
export function simulateRentalExit(
  analysis: RentalAnalysis,
  scenario: RentalExitScenario
): RentalExitResult {
  const currency =
    analysis.currency?.trim().toUpperCase() ||
    analysis.financials.currency?.trim().toUpperCase() ||
    null;
  const f = analysis.financials;
  const t = analysis.tenancy;
  const d = analysis.deposit;

  const moveOutMonth = Math.max(1, Math.min(36, Math.round(scenario.moveOutMonth)));
  const assumedDamage = Math.max(0, Math.round(scenario.assumedDamageDeductionMinor || 0));

  if (!currency || f.monthlyRentMinor === null) {
    return {
      currency,
      moveOutMonth,
      inLockIn: null,
      remainingLockInMonths: 0,
      rentPaidThroughMoveOutMinor: null,
      remainingLockInObligationMinor: null,
      noticeShortfallMonths: 0,
      noticeObligationMinor: null,
      earlyTerminationPenaltyMinor: null,
      contractualPaintingDeductionMinor: null,
      assumedDamageDeductionMinor: assumedDamage,
      totalEstimatedExitCostMinor: null,
      securityDepositHeldMinor: d.depositAmountMinor ?? f.securityDepositMinor ?? null,
      estimatedRefundableDepositMinor: null,
      estimatedAdditionalOutOfPocketMinor: null,
      verdictTitle: 'Insufficient financial terms to simulate exit',
      explanation: 'Monthly rent or currency is missing from the provided agreement.',
      guaranteedVsEstimatedNote:
        'Estimated exposure cannot be calculated without explicit rent and deposit figures.',
      uncertainties: ['Missing monthly rent or currency.'],
      basis: 'uncertain',
    };
  }

  const monthlyRent = Math.round(f.monthlyRentMinor);
  const monthlyMaint =
    f.maintenanceIncludedInRent === true
      ? 0
      : Math.max(0, Math.round(f.monthlyMaintenanceMinor ?? 0));
  const depositHeld =
    d.depositAmountMinor !== null
      ? Math.round(d.depositAmountMinor)
      : f.securityDepositMinor !== null
        ? Math.round(f.securityDepositMinor)
        : null;

  const uncertainties: string[] = [];

  // Lock-in remaining
  const inLockIn =
    t.lockInMonths !== null ? moveOutMonth < t.lockInMonths : null;
  const remainingLockInMonths =
    t.lockInMonths !== null ? Math.max(0, t.lockInMonths - moveOutMonth) : 0;
  const remainingLockInObligation =
    t.lockInMonths !== null ? remainingLockInMonths * monthlyRent : null;

  if (t.lockInMonths === null) {
    uncertainties.push(
      'Lock-in duration is not explicitly stated; confirm whether early move-out penalties apply.'
    );
  }

  // Notice shortfall
  const noticeMonthsEquivalent =
    t.noticePeriodMonths !== null
      ? t.noticePeriodMonths
      : t.noticePeriodDays !== null
        ? Math.round((t.noticePeriodDays / 30) * 100) / 100
        : null;

  let noticeShortfallMonths = 0;
  let noticeObligation: number | null = 0;
  if (!scenario.givesFullNotice) {
    if (noticeMonthsEquivalent !== null) {
      noticeShortfallMonths = noticeMonthsEquivalent;
      noticeObligation = Math.round(monthlyRent * noticeMonthsEquivalent);
    } else {
      noticeObligation = null;
      uncertainties.push(
        'Notice period is missing from the agreement; unserved notice cost cannot be computed.'
      );
    }
  }

  // Early termination penalty (only counted if inside lock-in and explicitly stated)
  let earlyPenalty = 0;
  if (inLockIn === true) {
    if (t.earlyTerminationPenaltyMinor !== null) {
      earlyPenalty = Math.round(t.earlyTerminationPenaltyMinor);
    } else if (t.earlyTerminationPenaltyMonths !== null) {
      earlyPenalty = Math.round(monthlyRent * t.earlyTerminationPenaltyMonths);
    }
  }

  // Contractual painting / cleaning deduction
  let paintingDeduction: number | null = 0;
  if (t.paintingDeductionMinor !== null) {
    paintingDeduction = Math.round(t.paintingDeductionMinor);
  } else if (t.paintingDeductionMonths !== null) {
    paintingDeduction = Math.round(monthlyRent * t.paintingDeductionMonths);
  } else if (t.paintingAndCleaningSummary) {
    paintingDeduction = null;
    uncertainties.push(
      'Painting/cleaning obligations are mentioned without a fixed currency cap; actual vendor charges may be deducted.'
    );
  }

  // Rent paid across lived months (including Year 2 escalation if applicable)
  let rentPaid = 0;
  const escalation = f.annualEscalationPercent ?? 0;
  for (let m = 1; m <= moveOutMonth; m += 1) {
    const yearIdx = Math.floor((m - 1) / 12);
    const rate =
      yearIdx === 0 || escalation === 0
        ? monthlyRent
        : Math.round(monthlyRent * (1 + escalation / 100) ** yearIdx);
    rentPaid += rate + monthlyMaint;
  }

  const components = [
    remainingLockInObligation ?? 0,
    noticeObligation ?? 0,
    earlyPenalty,
    paintingDeduction ?? 0,
    assumedDamage,
  ];
  const totalEstimatedExitCost = components.reduce((acc, v) => acc + v, 0);

  const estimatedRefundable =
    depositHeld !== null ? Math.max(0, depositHeld - totalEstimatedExitCost) : null;
  const estimatedAdditionalOutOfPocket =
    depositHeld !== null ? Math.max(0, totalEstimatedExitCost - depositHeld) : null;

  const basis: RentalExitResult['basis'] =
    uncertainties.length > 0 && (inLockIn === null || noticeObligation === null)
      ? 'uncertain'
      : 'calculated';

  const verdictTitle =
    inLockIn === true
      ? `Inside ${t.lockInMonths}-month lock-in (${remainingLockInMonths} month${remainingLockInMonths === 1 ? '' : 's'} remaining)`
      : !scenario.givesFullNotice && (noticeObligation ?? 0) > 0
        ? `Notice shortfall exposure: ${formatMinorCurrency(noticeObligation, currency, { trimZeroFraction: true })}`
        : inLockIn === false
          ? 'Lock-in completed — standard handover deductions apply'
          : 'Estimated exit exposure (verify missing lock-in/notice terms)';

  const explanation =
    totalEstimatedExitCost > 0
      ? `Moving out at Month ${moveOutMonth}${scenario.givesFullNotice ? ' with full notice' : ' without serving notice'} results in an estimated contractual exposure of ${formatMinorCurrency(totalEstimatedExitCost, currency, { trimZeroFraction: true })}${depositHeld !== null ? ` against ${formatMinorCurrency(depositHeld, currency, { trimZeroFraction: true })} deposit held.` : '.'}`
      : `Moving out at Month ${moveOutMonth} with full notice and zero assumed damage shows ${formatMinorCurrency(0, currency, { trimZeroFraction: true })} estimated exit deductions (full deposit expected back if inspection finds no damage).`;

  if (!d.refundDeadlineDays && !d.refundDeadlineSummary) {
    uncertainties.push('Security deposit refund deadline is not specified.');
  }

  return {
    currency,
    moveOutMonth,
    inLockIn,
    remainingLockInMonths,
    rentPaidThroughMoveOutMinor: rentPaid,
    remainingLockInObligationMinor: remainingLockInObligation,
    noticeShortfallMonths,
    noticeObligationMinor: noticeObligation,
    earlyTerminationPenaltyMinor: earlyPenalty,
    contractualPaintingDeductionMinor: paintingDeduction,
    assumedDamageDeductionMinor: assumedDamage,
    totalEstimatedExitCostMinor: totalEstimatedExitCost,
    securityDepositHeldMinor: depositHeld,
    estimatedRefundableDepositMinor: estimatedRefundable,
    estimatedAdditionalOutOfPocketMinor: estimatedAdditionalOutOfPocket,
    verdictTitle,
    explanation,
    guaranteedVsEstimatedNote:
      'These figures are estimated contractual exposure — NOT guaranteed final payable or refundable amounts. Actual deductions depend on joint move-out inspection, bills, and local tenancy rules.',
    uncertainties,
    basis,
  };
}
