import type {
  BillingEvent,
  SubscriptionAnalysis,
} from '../types/subscription.js';
import { formatMinorCurrency } from './formatters.js';

export type SimulationVerdict =
  | 'avoids_next_charge'
  | 'too_late_for_next'
  | 'no_auto_renewal'
  | 'uncertain';

export interface CancellationSimulationScenario {
  /** 1-indexed day from activation (Day 1 = signup day, Day 8 = first paid day after 7-day trial). */
  cancelDay: number;
  /** Optional hours before the upcoming billing event if user selects exact timing. */
  hoursBeforeNextBill?: number | null;
}

export interface CancellationSimulationPreset {
  id: string;
  label: string;
  cancelDay: number;
  hoursBeforeNextBill: number | null;
}

export interface CancellationSimulationResult {
  verdict: SimulationVerdict;
  verdictTitle: string;
  currency: string | null;
  cancelDay: number;
  paidAlreadyMinor: number | null;
  nextBillingDay: number | null;
  nextChargeMinor: number | null;
  avoidableFutureMinor: number | null;
  earlyExitFeeMinor: number | null;
  preventsFutureCharges: boolean | null;
  accessContinuesSummary: string;
  refundSummary: string;
  noticeRequiredHours: number | null;
  noticeSummary: string;
  explanation: string;
  uncertainties: string[];
  basis: 'calculated' | 'uncertain';
}

function getNoticeHours(analysis: SubscriptionAnalysis): number | null {
  const c = analysis.cancellation;
  if (!c) return null;
  if (typeof c.noticePeriodHours === 'number' && c.noticePeriodHours >= 0) {
    return c.noticePeriodHours;
  }
  if (typeof c.noticePeriodDays === 'number' && c.noticePeriodDays >= 0) {
    return c.noticePeriodDays * 24;
  }
  return null;
}

function getPaidBillingEvents(analysis: SubscriptionAnalysis): BillingEvent[] {
  const longest = [...analysis.projections].sort((a, b) => b.months - a.months)[0];
  if (!longest?.billingEvents?.length) return [];
  return [...longest.billingEvents]
    .filter((ev) => ev.amountMinor > 0)
    .sort((a, b) => a.dayOffset - b.dayOffset);
}

export function buildCancellationPresets(
  analysis: SubscriptionAnalysis
): CancellationSimulationPreset[] {
  const paidEvents = getPaidBillingEvents(analysis);
  const trialDays = analysis.trial?.durationDays ?? 0;
  const presets: CancellationSimulationPreset[] = [];

  if (trialDays >= 2) {
    presets.push({
      id: 'during-trial',
      label: `Day ${Math.max(1, trialDays - 1)} (during trial)`,
      cancelDay: Math.max(1, trialDays - 1),
      hoursBeforeNextBill: null,
    });
  }

  const firstPaid = paidEvents[0];
  const secondPaid = paidEvents[1];
  const noticeHours = getNoticeHours(analysis);

  if (firstPaid) {
    const firstBillDay = firstPaid.dayOffset + 1;
    if (noticeHours !== null && noticeHours > 0 && firstBillDay > 1) {
      presets.push({
        id: 'meet-notice-first',
        label: `Day ${firstBillDay - 1} (${noticeHours}h+ before Day ${firstBillDay})`,
        cancelDay: firstBillDay - 1,
        hoursBeforeNextBill: noticeHours,
      });
      presets.push({
        id: 'miss-notice-first',
        label: `Day ${firstBillDay - 1} (<${noticeHours}h before Day ${firstBillDay})`,
        cancelDay: firstBillDay - 1,
        hoursBeforeNextBill: Math.max(1, Math.floor(noticeHours / 4)),
      });
    }
    presets.push({
      id: 'after-first-bill',
      label: `Day ${firstBillDay} (after first charge)`,
      cancelDay: firstBillDay,
      hoursBeforeNextBill: null,
    });
  }

  if (secondPaid) {
    const secondBillDay = secondPaid.dayOffset + 1;
    presets.push({
      id: 'before-second-bill',
      label: `Day ${Math.max(1, secondBillDay - 2)} (before Day ${secondBillDay} renewal)`,
      cancelDay: Math.max(1, secondBillDay - 2),
      hoursBeforeNextBill: null,
    });
    presets.push({
      id: 'after-second-bill',
      label: `Day ${secondBillDay} (after Day ${secondBillDay} renewal)`,
      cancelDay: secondBillDay,
      hoursBeforeNextBill: null,
    });
  }

  if (presets.length === 0) {
    presets.push(
      { id: 'day-5', label: 'Day 5', cancelDay: 5, hoursBeforeNextBill: null },
      { id: 'day-30', label: 'Day 30', cancelDay: 30, hoursBeforeNextBill: null },
      { id: 'day-90', label: 'Day 90', cancelDay: 90, hoursBeforeNextBill: null }
    );
  }

  return presets;
}

/**
 * Deterministic cancellation scenario simulator.
 * Calculates outcomes strictly from extracted terms and minor-unit billingEvents.
 * Never invents missing notice windows, renewal dates, or refund rights.
 */
export function simulateCancellation(
  analysis: SubscriptionAnalysis,
  scenario: CancellationSimulationScenario
): CancellationSimulationResult {
  const c = analysis.cancellation;
  const currency =
    analysis.currency?.trim().toUpperCase() ||
    analysis.recurringPrice?.currency?.trim().toUpperCase() ||
    null;

  const cancelDay = Math.max(1, Math.round(scenario.cancelDay));
  const cancelOffset = cancelDay - 1; // 0-indexed offset from activation (Day 1 = offset 0, Day 8 = offset 7)
  const noticeRequiredHours = getNoticeHours(analysis);
  const noticeSummary =
    noticeRequiredHours !== null
      ? noticeRequiredHours % 24 === 0 && c?.noticePeriodHours == null
        ? `At least ${noticeRequiredHours / 24} day${noticeRequiredHours / 24 === 1 ? '' : 's'} before the next billing event`
        : `At least ${noticeRequiredHours} hour${noticeRequiredHours === 1 ? '' : 's'} before the next billing event`
      : c?.noticeSummary || 'Not specified in the provided terms.';

  const accessContinuesSummary =
    c?.accessContinuesAfterCancellation === true
      ? 'Access continues through the end of the current paid period.'
      : c?.accessContinuesAfterCancellation === false
        ? 'Access ends immediately upon cancellation.'
        : 'Not specified whether access continues until the end of the paid period.';

  const refundSummary =
    c?.currentPeriodRefundable === true
      ? c.refundConditionSummary || 'Refund terms are stated in the agreement; verify eligibility conditions.'
      : c?.currentPeriodRefundable === false
        ? c.refundConditionSummary || 'No general refund entitlement for unused days in the current paid period.'
        : 'Not specified in the provided terms.';

  const earlyExitFeeMinor =
    analysis.minimumCommitment?.earlyExitFeeMinor ?? null;

  const uncertainties: string[] = [];
  if (noticeRequiredHours === null) {
    uncertainties.push(
      'Exact notice window (hours or days prior to billing) is missing from the terms, so cutoff eligibility cannot be guaranteed.'
    );
  }
  if (c?.stopsRenewalImmediately === null || c?.stopsRenewalImmediately === undefined) {
    uncertainties.push(
      'The agreement does not explicitly confirm whether cancelling immediately halts the next scheduled renewal.'
    );
  }
  if (c?.currentPeriodRefundable === null || c?.currentPeriodRefundable === undefined) {
    uncertainties.push(
      'Refund eligibility for already-billed charges is not specified in the provided terms.'
    );
  }

  const paidEvents = getPaidBillingEvents(analysis);

  // Guard: non-renewing subscription
  if (analysis.autoRenewal === false) {
    const firstBill = paidEvents[0] ?? null;
    return {
      verdict: 'no_auto_renewal',
      verdictTitle: 'No automatic renewal stated',
      currency,
      cancelDay,
      paidAlreadyMinor:
        paidEvents.length > 0
          ? paidEvents
              .filter((e) => e.dayOffset <= cancelOffset)
              .reduce((sum, e) => sum + e.amountMinor, 0)
          : null,
      nextBillingDay: firstBill ? firstBill.dayOffset + 1 : null,
      nextChargeMinor: firstBill && firstBill.dayOffset > cancelOffset ? firstBill.amountMinor : null,
      avoidableFutureMinor: 0,
      earlyExitFeeMinor,
      preventsFutureCharges: false,
      accessContinuesSummary,
      refundSummary,
      noticeRequiredHours,
      noticeSummary,
      explanation:
        'The terms indicate automatic renewal is disabled, so no further renewal charges are projected beyond the initial paid term.',
      uncertainties,
      basis: 'calculated',
    };
  }

  // Guard: insufficient pricing or renewal schedule
  if (!currency || paidEvents.length === 0 || analysis.autoRenewal === null) {
    if (analysis.autoRenewal === null) {
      uncertainties.push('Automatic renewal status is not specified in the provided terms.');
    }
    if (paidEvents.length === 0) {
      uncertainties.push(
        'A reliable billing schedule could not be built because recurring price, interval, or currency is missing.'
      );
    }

    return {
      verdict: 'uncertain',
      verdictTitle: 'Insufficient terms to calculate exact outcome',
      currency,
      cancelDay,
      paidAlreadyMinor: null,
      nextBillingDay: null,
      nextChargeMinor: null,
      avoidableFutureMinor: null,
      earlyExitFeeMinor,
      preventsFutureCharges: null,
      accessContinuesSummary,
      refundSummary,
      noticeRequiredHours,
      noticeSummary,
      explanation:
        'FinePrint will not invent missing billing dates, notice windows, or refund rules. Confirm the missing terms directly with the provider before committing.',
      uncertainties,
      basis: 'uncertain',
    };
  }

  // Events on or before cancelOffset are already billed on that day (unless user explicitly specifies hours before that day's bill).
  const hasExplicitLeadHours =
    scenario.hoursBeforeNextBill !== null &&
    scenario.hoursBeforeNextBill !== undefined;

  const alreadyBilled = paidEvents.filter((e) => e.dayOffset <= cancelOffset);
  const upcoming = paidEvents.filter((e) => e.dayOffset > cancelOffset);
  const paidAlreadyMinor = alreadyBilled.reduce((sum, e) => sum + e.amountMinor, 0);
  const nextEvent = upcoming[0] ?? null;

  if (!nextEvent) {
    return {
      verdict: 'uncertain',
      verdictTitle: 'Beyond the 12-period simulation window',
      currency,
      cancelDay,
      paidAlreadyMinor,
      nextBillingDay: null,
      nextChargeMinor: null,
      avoidableFutureMinor: null,
      earlyExitFeeMinor,
      preventsFutureCharges: null,
      accessContinuesSummary,
      refundSummary,
      noticeRequiredHours,
      noticeSummary,
      explanation: `No further billing event falls inside the modelled 12-period window after Day ${cancelDay}.`,
      uncertainties,
      basis: 'uncertain',
    };
  }

  const nextBillingDay = nextEvent.dayOffset + 1;
  const approxHoursUntilNextBill = hasExplicitLeadHours
    ? (scenario.hoursBeforeNextBill as number)
    : Math.max(0, (nextEvent.dayOffset - cancelOffset) * 24);

  const meetsNotice =
    noticeRequiredHours === null
      ? null
      : approxHoursUntilNextBill >= noticeRequiredHours;

  if (meetsNotice === null) {
    return {
      verdict: 'uncertain',
      verdictTitle: `Next charge projected on Day ${nextBillingDay} — notice cutoff unknown`,
      currency,
      cancelDay,
      paidAlreadyMinor,
      nextBillingDay,
      nextChargeMinor: nextEvent.amountMinor,
      avoidableFutureMinor: null,
      earlyExitFeeMinor,
      preventsFutureCharges: null,
      accessContinuesSummary,
      refundSummary,
      noticeRequiredHours,
      noticeSummary,
      explanation: `By Day ${cancelDay}, ${formatMinorCurrency(paidAlreadyMinor, currency, { trimZeroFraction: true })} has been billed. Because the required notice window is missing from the terms, FinePrint cannot confirm whether cancelling now avoids the Day ${nextBillingDay} charge of ${formatMinorCurrency(nextEvent.amountMinor, currency, { trimZeroFraction: true })}.`,
      uncertainties,
      basis: 'uncertain',
    };
  }

  if (meetsNotice) {
    const avoidableFutureMinor =
      earlyExitFeeMinor !== null
        ? null
        : upcoming.reduce((sum, e) => sum + e.amountMinor, 0);

    return {
      verdict: 'avoids_next_charge',
      verdictTitle: `Avoids the Day ${nextBillingDay} charge`,
      currency,
      cancelDay,
      paidAlreadyMinor,
      nextBillingDay,
      nextChargeMinor: nextEvent.amountMinor,
      avoidableFutureMinor,
      earlyExitFeeMinor,
      preventsFutureCharges: true,
      accessContinuesSummary,
      refundSummary,
      noticeRequiredHours,
      noticeSummary,
      explanation:
        earlyExitFeeMinor !== null
          ? `Cancelling on Day ${cancelDay} meets the stated notice window before Day ${nextBillingDay}, though an early-exit fee (${formatMinorCurrency(earlyExitFeeMinor, analysis.minimumCommitment?.earlyExitCurrency ?? currency, { trimZeroFraction: true })}) may apply.`
          : `Cancelling on Day ${cancelDay} (${approxHoursUntilNextBill}h before billing) meets the required notice period and prevents the Day ${nextBillingDay} charge of ${formatMinorCurrency(nextEvent.amountMinor, currency, { trimZeroFraction: true })} (and ${formatMinorCurrency(avoidableFutureMinor ?? 0, currency, { trimZeroFraction: true })} across the remaining 12-period schedule).`,
      uncertainties,
      basis: 'calculated',
    };
  }

  // Too late for the immediately upcoming billing event -> it still bills, subsequent events are avoided!
  const subsequentUpcoming = upcoming.slice(1);
  const avoidableAfterNextMinor =
    earlyExitFeeMinor !== null
      ? null
      : subsequentUpcoming.reduce((sum, e) => sum + e.amountMinor, 0);

  return {
    verdict: 'too_late_for_next',
    verdictTitle: `Misses the notice cutoff for Day ${nextBillingDay}`,
    currency,
    cancelDay,
    paidAlreadyMinor,
    nextBillingDay,
    nextChargeMinor: nextEvent.amountMinor,
    avoidableFutureMinor: avoidableAfterNextMinor,
    earlyExitFeeMinor,
    preventsFutureCharges: false,
    accessContinuesSummary,
    refundSummary,
    noticeRequiredHours,
    noticeSummary,
    explanation: `With ${approxHoursUntilNextBill}h remaining before Day ${nextBillingDay}, cancelling misses the ${noticeRequiredHours}-hour notice requirement. Expect the Day ${nextBillingDay} charge of ${formatMinorCurrency(nextEvent.amountMinor, currency, { trimZeroFraction: true })} to still post; cancelling stops renewals after that cycle${avoidableAfterNextMinor !== null ? ` (avoiding ${formatMinorCurrency(avoidableAfterNextMinor, currency, { trimZeroFraction: true })} in later projected charges)` : ''}.`,
    uncertainties,
    basis: 'calculated',
  };
}
