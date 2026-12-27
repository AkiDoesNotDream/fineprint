import type {
  BillingEvent,
  BillingInterval,
  MinimumCommitment,
  PriceTerm,
  Projection,
  ScheduledPriceChange,
} from '../types/subscription.js';
import { formatIntervalLabel, formatMinorCurrency } from './formatters.js';

export const PROJECTION_HORIZONS: ReadonlyArray<1 | 3 | 6 | 12> = [1, 3, 6, 12];

/**
 * Deterministic horizon lengths in days.
 * 1m=30, 3m=90, 6m=180, 12m=365 ensures monthly billing starting Day 0
 * produces exactly 1, 3, 6, and 12 charges respectively.
 */
const HORIZON_DAYS: Record<1 | 3 | 6 | 12, number> = {
  1: 30,
  3: 90,
  6: 180,
  12: 365,
};

/** Neutral non-leap anchor year used solely for deterministic month-length stepping. */
const ANCHOR_YEAR = 2025;
const ANCHOR_MONTH = 0; // January (31 days)
const ANCHOR_DAY = 1;
const MS_PER_DAY = 86_400_000;

function addCalendarMonthsDayOffset(startDayOffset: number, monthsToAdd: number): number {
  const startUtc = Date.UTC(ANCHOR_YEAR, ANCHOR_MONTH, ANCHOR_DAY + startDayOffset);
  const startDate = new Date(startUtc);
  const targetYear = startDate.getUTCFullYear();
  const targetMonthIndex = startDate.getUTCMonth() + monthsToAdd;
  const targetDay = startDate.getUTCDate();

  // Clamp day to the last day of target month (e.g., Jan 31 + 1 month -> Feb 28).
  const maxDayInMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(targetDay, maxDayInMonth);
  const targetUtc = Date.UTC(targetYear, targetMonthIndex, clampedDay);
  const anchorUtc = Date.UTC(ANCHOR_YEAR, ANCHOR_MONTH, ANCHOR_DAY);
  return Math.round((targetUtc - anchorUtc) / MS_PER_DAY);
}

function advanceDayOffset(
  startDayOffset: number,
  interval: BillingInterval,
  cycleIndex: number,
  intervalDays?: number | null
): number | null {
  if (intervalDays !== null && intervalDays !== undefined && intervalDays > 0) {
    return startDayOffset + cycleIndex * intervalDays;
  }
  switch (interval) {
    case 'weekly':
      return startDayOffset + cycleIndex * 7;
    case 'monthly':
      return addCalendarMonthsDayOffset(startDayOffset, cycleIndex);
    case 'quarterly':
      return addCalendarMonthsDayOffset(startDayOffset, cycleIndex * 3);
    case 'yearly':
      return addCalendarMonthsDayOffset(startDayOffset, cycleIndex * 12);
    case 'one_time':
      return cycleIndex === 0 ? startDayOffset : null;
    case 'unknown':
    default:
      return null;
  }
}

export interface CostCalculationInput {
  currency: string | null;
  trial: {
    durationDays: number | null;
    priceMinor: number | null;
  } | null;
  introductoryPrice: PriceTerm | null;
  recurringPrice: PriceTerm | null;
  oneTimeFees: PriceTerm[];
  priceChanges: ScheduledPriceChange[];
  autoRenewal: boolean | null;
  firstChargeAfterDays: number | null;
  minimumCommitment: MinimumCommitment | null;
}

function resolvePrimaryCurrency(input: CostCalculationInput): string | null {
  return (
    input.currency?.trim().toUpperCase() ||
    input.recurringPrice?.currency?.trim().toUpperCase() ||
    input.introductoryPrice?.currency?.trim().toUpperCase() ||
    input.oneTimeFees[0]?.currency?.trim().toUpperCase() ||
    null
  );
}

function assertIntegerMinor(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    return Math.max(0, Math.round(value));
  }
  return value;
}

/**
 * Deterministic subscription commitment calculator.
 * Uses integer minor currency units only (e.g., paise for INR, cents for USD).
 * Never invents missing prices or billing intervals.
 */
export function calculateProjections(input: CostCalculationInput): Projection[] {
  const currency = resolvePrimaryCurrency(input);
  const globalAssumptions: string[] = [];
  const globalUncertainties: string[] = [];

  if (!currency || !input.recurringPrice) {
    return PROJECTION_HORIZONS.map((months) => ({
      months,
      totalMinor: null,
      currency: currency ?? 'UNKNOWN',
      breakdown: [
        'Total cannot be calculated because the regular recurring price or currency is not clearly specified in the provided terms.',
      ],
      assumptions: [
        'No missing prices, intervals, or billing dates were invented.',
      ],
      uncertainties: [
        !currency
          ? 'Currency is missing or ambiguous in the provided terms.'
          : 'Recurring subscription price is missing or ambiguous in the provided terms.',
      ],
      billingEvents: [],
    }));
  }

  const recurring = input.recurringPrice;
  const recurringCurrency = recurring.currency.trim().toUpperCase();

  // Guard against unknown recurring interval.
  if (recurring.interval === 'unknown') {
    return PROJECTION_HORIZONS.map((months) => ({
      months,
      totalMinor: null,
      currency: recurringCurrency,
      breakdown: [
        `Recurring price (${formatMinorCurrency(recurring.amountMinor, recurringCurrency)}) was identified, but its billing frequency is not specified.`,
      ],
      assumptions: ['No billing frequency was assumed.'],
      uncertainties: [
        'Billing interval (weekly, monthly, quarterly, or yearly) is missing from the provided terms.',
      ],
      billingEvents: [],
    }));
  }

  // Guard against mixed currencies across components.
  const currencyMismatch =
    (input.introductoryPrice &&
      input.introductoryPrice.currency.trim().toUpperCase() !== recurringCurrency) ||
    input.oneTimeFees.some(
      (fee) => fee.currency.trim().toUpperCase() !== recurringCurrency
    );

  if (currencyMismatch) {
    return PROJECTION_HORIZONS.map((months) => ({
      months,
      totalMinor: null,
      currency: recurringCurrency,
      breakdown: [
        'Multiple currencies appear in the extracted pricing terms; totals cannot be safely summed without an explicit FX rate.',
      ],
      assumptions: ['Cross-currency conversion was not guessed.'],
      uncertainties: [
        'One-time fees or introductory pricing use a different currency than the recurring price.',
      ],
      billingEvents: [],
    }));
  }

  const trialDays =
    input.trial && input.trial.durationDays !== null && input.trial.durationDays > 0
      ? input.trial.durationDays
      : 0;
  const trialPriceMinor =
    input.trial && input.trial.priceMinor !== null
      ? assertIntegerMinor(input.trial.priceMinor)
      : 0;

  if (input.trial && input.trial.durationDays === null) {
    globalUncertainties.push(
      'A trial is mentioned, but its exact duration in days is not specified; projections assume billing begins on Day 0.'
    );
  }
  if (input.trial && trialDays > 0 && input.trial.priceMinor === null) {
    globalAssumptions.push(
      `Trial price was not explicitly stated as a numeric figure; treated as ${formatMinorCurrency(0, recurringCurrency)} based on free-trial description.`
    );
  }

  // Determine when the first paid cycle starts (Day offset from signup Day 0).
  const firstPaidDay =
    input.firstChargeAfterDays !== null && input.firstChargeAfterDays >= 0
      ? input.firstChargeAfterDays
      : recurring.appliesAfterDays !== null &&
          recurring.appliesAfterDays !== undefined &&
          recurring.appliesAfterDays >= 0
        ? recurring.appliesAfterDays
        : input.introductoryPrice?.appliesAfterDays !== null &&
            input.introductoryPrice?.appliesAfterDays !== undefined &&
            input.introductoryPrice.appliesAfterDays >= 0
          ? input.introductoryPrice.appliesAfterDays
          : trialDays;

  if (trialDays > 0 && firstPaidDay === trialDays) {
    globalAssumptions.push(
      `Assumes you do not cancel during the ${trialDays}-day trial, so the first recurring charge occurs on Day ${firstPaidDay}.`
    );
  } else if (firstPaidDay === 0) {
    globalAssumptions.push('Assumes first billing cycle begins on Day 0 (signup date).');
  } else {
    globalAssumptions.push(
      `First paid charge is projected at Day ${firstPaidDay} based on stated terms.`
    );
  }

  // Check if auto-renewal is explicitly false or unknown.
  const stopsAfterInitialCycle = input.autoRenewal === false;
  if (stopsAfterInitialCycle) {
    globalAssumptions.push(
      'Automatic renewal is explicitly disabled; projections stop after the initial paid term unless renewed manually.'
    );
  } else if (input.autoRenewal === null) {
    globalUncertainties.push(
      'Automatic renewal status is not explicitly specified; projections assume continuous billing to show full exposure if kept active.'
    );
  } else {
    globalAssumptions.push(
      'Assumes subscription remains active with automatic renewal enabled across the entire projection period.'
    );
  }

  // Sort eligible scheduled price changes (only those with explicit effectiveAfterDays and matching currency).
  const applicablePriceChanges = input.priceChanges
    .filter(
      (pc) =>
        pc.effectiveAfterDays !== null &&
        pc.effectiveAfterDays >= 0 &&
        pc.currency.trim().toUpperCase() === recurringCurrency &&
        pc.interval !== 'unknown'
    )
    .sort((a, b) => (a.effectiveAfterDays as number) - (b.effectiveAfterDays as number));

  for (const pc of input.priceChanges) {
    if (pc.effectiveAfterDays === null) {
      globalUncertainties.push(
        `Scheduled or potential price change ("${pc.label}" to ${formatMinorCurrency(pc.newAmountMinor, pc.currency)}) has no exact day offset from signup and is excluded from arithmetic totals.`
      );
    } else if (pc.currency.trim().toUpperCase() !== recurringCurrency) {
      globalUncertainties.push(
        `Price change "${pc.label}" specifies ${pc.currency}, which differs from ${recurringCurrency}, so it is excluded from arithmetic totals.`
      );
    }
  }

  // Note tax / unknown fee uncertainty.
  if (recurring.intervalDays) {
    globalAssumptions.push(
      `Billing cadence uses the stated ${recurring.intervalDays}-day period (${input.introductoryPrice?.intervalDays ? `intro every ${input.introductoryPrice.intervalDays}d, ` : ''}regular every ${recurring.intervalDays}d) with integer minor currency units.`
    );
  } else {
    globalAssumptions.push(
      'Projections use exact calendar-month stepping from signup Day 0 (1m = 30d, 3m = 90d, 6m = 180d, 12m = 365d) and integer minor currency units.'
    );
  }
  globalUncertainties.push(
    'Taxes (e.g., GST/VAT/sales tax), payment gateway surcharges, or FX fees are excluded unless explicitly itemized in the terms.'
  );

  // Introductory pricing setup.
  const intro = input.introductoryPrice;
  const introStartDay =
    intro?.appliesAfterDays !== null && intro?.appliesAfterDays !== undefined
      ? intro.appliesAfterDays
      : trialDays;
  let introHasUnboundedDuration = false;
  if (intro && intro.interval !== 'unknown' && intro.interval !== 'one_time') {
    if (intro.durationCycles === null && intro.durationDays === null) {
      introHasUnboundedDuration = true;
      globalUncertainties.push(
        `Introductory pricing (${formatMinorCurrency(intro.amountMinor, intro.currency)}/${formatIntervalLabel(intro.interval)}) does not specify how many cycles it lasts; modeled as 1 introductory cycle before regular pricing.`
      );
    }
  }

  return PROJECTION_HORIZONS.map((months) => {
    const horizonDays = HORIZON_DAYS[months];
    const events: BillingEvent[] = [];
    const breakdown: string[] = [];
    const assumptions = [...globalAssumptions];
    const uncertainties = [...globalUncertainties];

    // 1. Trial event (recorded even if 0 for transparent breakdown).
    if (input.trial && trialDays > 0) {
      events.push({
        dayOffset: 0,
        label:
          trialPriceMinor === 0
            ? `${trialDays}-day free trial`
            : `${trialDays}-day paid trial`,
        amountMinor: trialPriceMinor,
        currency: recurringCurrency,
        category: 'trial',
      });
    }

    // 2. One-time fees within horizon.
    for (const fee of input.oneTimeFees) {
      const feeDay =
        fee.appliesAfterDays !== null && fee.appliesAfterDays !== undefined
          ? Math.max(0, fee.appliesAfterDays)
          : 0;
      if (feeDay < horizonDays) {
        events.push({
          dayOffset: feeDay,
          label: fee.label,
          amountMinor: assertIntegerMinor(fee.amountMinor),
          currency: recurringCurrency,
          category: 'one_time',
        });
      }
    }

    // 3. Introductory pricing events (if any).
    let regularStartDay = firstPaidDay;
    if (intro && intro.interval !== 'unknown') {
      if (intro.interval === 'one_time') {
        if (introStartDay < horizonDays) {
          events.push({
            dayOffset: introStartDay,
            label: `${intro.label} (introductory one-time)`,
            amountMinor: assertIntegerMinor(intro.amountMinor),
            currency: recurringCurrency,
            category: 'introductory',
          });
        }
        if (
          recurring.appliesAfterDays !== null &&
          recurring.appliesAfterDays !== undefined
        ) {
          regularStartDay = recurring.appliesAfterDays;
        } else if (intro.durationDays) {
          regularStartDay = introStartDay + intro.durationDays;
        } else {
          // If intro is a one-time promo for the first period, assume regular starts after one recurring cycle.
          const afterOne = advanceDayOffset(
            introStartDay,
            recurring.interval,
            1,
            recurring.intervalDays
          );
          regularStartDay = afterOne ?? introStartDay;
        }
      } else {
        const maxIntroCycles =
          intro.durationCycles ?? (introHasUnboundedDuration ? 1 : 999);
        let cycleIdx = 0;
        let lastNextDay = introStartDay;

        while (cycleIdx < maxIntroCycles) {
          const eventDay = advanceDayOffset(
            introStartDay,
            intro.interval,
            cycleIdx,
            intro.intervalDays
          );
          if (eventDay === null) break;
          if (intro.durationDays !== null && intro.durationDays !== undefined) {
            if (eventDay >= introStartDay + intro.durationDays) break;
          }
          if (eventDay >= horizonDays) {
            lastNextDay = eventDay;
            break;
          }
          events.push({
            dayOffset: eventDay,
            label: `${intro.label} (intro cycle #${cycleIdx + 1})`,
            amountMinor: assertIntegerMinor(intro.amountMinor),
            currency: recurringCurrency,
            category: 'introductory',
          });
          cycleIdx += 1;
          const next = advanceDayOffset(
            introStartDay,
            intro.interval,
            cycleIdx,
            intro.intervalDays
          );
          lastNextDay = next ?? eventDay;
        }

        if (
          recurring.appliesAfterDays !== null &&
          recurring.appliesAfterDays !== undefined &&
          recurring.appliesAfterDays >= introStartDay
        ) {
          regularStartDay = recurring.appliesAfterDays;
        } else if (intro.durationDays !== null && intro.durationDays !== undefined) {
          regularStartDay = introStartDay + intro.durationDays;
        } else {
          regularStartDay = lastNextDay;
        }
      }
    }

    // 4. Regular recurring charges (with scheduled price changes if applicable).
    let maxCyclesAllowed = Number.POSITIVE_INFINITY;
    if (stopsAfterInitialCycle) {
      if (input.minimumCommitment?.durationDays && input.minimumCommitment.durationDays > 0) {
        // Compute cycles covered inside the non-renewing minimum commitment.
        maxCyclesAllowed = 0;
        for (let k = 0; k < 400; k += 1) {
          const d = advanceDayOffset(
            regularStartDay,
            recurring.interval,
            k,
            recurring.intervalDays
          );
          if (d === null || d >= regularStartDay + input.minimumCommitment.durationDays) break;
          maxCyclesAllowed += 1;
        }
        maxCyclesAllowed = Math.max(1, maxCyclesAllowed);
      } else {
        maxCyclesAllowed = intro ? 0 : 1;
      }
    }

    if (recurring.interval === 'one_time') {
      if (regularStartDay < horizonDays && maxCyclesAllowed > 0) {
        events.push({
          dayOffset: regularStartDay,
          label: recurring.label,
          amountMinor: assertIntegerMinor(recurring.amountMinor),
          currency: recurringCurrency,
          category: 'recurring',
        });
      }
    } else {
      let cycleIndex = 0;
      while (cycleIndex < maxCyclesAllowed && cycleIndex < 400) {
        const eventDay = advanceDayOffset(
          regularStartDay,
          recurring.interval,
          cycleIndex,
          recurring.intervalDays
        );
        if (eventDay === null || eventDay >= horizonDays) {
          if (eventDay === horizonDays && cycleIndex === 0 && trialDays > 0) {
            uncertainties.push(
              `First recurring charge occurs right at Day ${eventDay}, immediately after this ${horizonDays}-day window closes.`
            );
          }
          break;
        }

        // Determine if a scheduled price change is active on eventDay.
        let activePriceMinor = assertIntegerMinor(recurring.amountMinor);
        let activeLabel = `${recurring.label} (cycle #${cycleIndex + 1})`;
        let activeCategory: BillingEvent['category'] = 'recurring';

        for (const pc of applicablePriceChanges) {
          if (
            pc.effectiveAfterDays !== null &&
            eventDay >= pc.effectiveAfterDays
          ) {
            activePriceMinor = assertIntegerMinor(pc.newAmountMinor);
            activeLabel = `${pc.label} (updated rate, cycle #${cycleIndex + 1})`;
            activeCategory = 'price_change';
          }
        }

        events.push({
          dayOffset: eventDay,
          label: activeLabel,
          amountMinor: activePriceMinor,
          currency: recurringCurrency,
          category: activeCategory,
        });

        cycleIndex += 1;
      }
    }

    events.sort((a, b) => a.dayOffset - b.dayOffset);

    // Sum using strictly integer minor units.
    let totalMinor = 0;
    for (const event of events) {
      totalMinor += assertIntegerMinor(event.amountMinor);
    }

    // Build human-readable grouped breakdown.
    const trialEvents = events.filter((e) => e.category === 'trial');
    const oneTimeEvents = events.filter((e) => e.category === 'one_time');
    const introEvents = events.filter((e) => e.category === 'introductory');
    const regularEvents = events.filter((e) => e.category === 'recurring');
    const priceChangeEvents = events.filter((e) => e.category === 'price_change');

    for (const ev of trialEvents) {
      breakdown.push(
        `Day ${ev.dayOffset}: ${ev.label} — ${formatMinorCurrency(ev.amountMinor, recurringCurrency)}`
      );
    }
    for (const ev of oneTimeEvents) {
      breakdown.push(
        `Day ${ev.dayOffset}: ${ev.label} (one-time) — ${formatMinorCurrency(ev.amountMinor, recurringCurrency)}`
      );
    }
    if (introEvents.length > 0) {
      const introSum = introEvents.reduce((acc, e) => acc + e.amountMinor, 0);
      breakdown.push(
        `${introEvents.length} introductory charge${introEvents.length > 1 ? 's' : ''} — ${formatMinorCurrency(introSum, recurringCurrency)}`
      );
    }
    if (regularEvents.length > 0) {
      const regSum = regularEvents.reduce((acc, e) => acc + e.amountMinor, 0);
      breakdown.push(
        `${regularEvents.length} × ${formatMinorCurrency(recurring.amountMinor, recurringCurrency)}/${formatIntervalLabel(recurring.interval)} recurring charge${regularEvents.length > 1 ? 's' : ''} — ${formatMinorCurrency(regSum, recurringCurrency)}`
      );
    }
    if (priceChangeEvents.length > 0) {
      const changeSum = priceChangeEvents.reduce((acc, e) => acc + e.amountMinor, 0);
      breakdown.push(
        `${priceChangeEvents.length} post-increase recurring charge${priceChangeEvents.length > 1 ? 's' : ''} — ${formatMinorCurrency(changeSum, recurringCurrency)}`
      );
    }

    if (breakdown.length === 0) {
      breakdown.push(
        `No charges fall inside the ${months}-month (${horizonDays}-day) window.`
      );
    }

    return {
      months,
      totalMinor,
      currency: recurringCurrency,
      breakdown,
      assumptions,
      uncertainties,
      billingEvents: events,
    };
  });
}
