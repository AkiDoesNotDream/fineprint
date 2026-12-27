import type {
  CancellationChecklistItem,
  CancellationIntelligence,
  Evidence,
  MinimumCommitment,
  PriceTerm,
} from '../types/subscription.js';
import { formatIntervalLabel, formatMinorCurrency } from './formatters.js';

export const NOT_SPECIFIED_TEXT = 'Not specified in the provided terms.';

export interface CancellationInput {
  autoRenewal: boolean | null;
  trial: { durationDays: number | null; priceMinor: number | null } | null;
  recurringPrice: PriceTerm | null;
  minimumCommitment: MinimumCommitment | null;
  method: string | null;
  noticePeriodDays: number | null;
  noticePeriodHours?: number | null;
  noticeSummary: string | null;
  deadlineOrTrigger: string | null;
  stopsRenewalImmediately: boolean | null;
  accessContinuesAfterCancellation: boolean | null;
  prerequisites: string[];
  cancellationEvidence: Evidence[];
  currentPeriodRefundable: boolean | null;
  refundConditionSummary: string | null;
  refundEvidence: Evidence[];
}

export function buildCancellationIntelligence(
  input: CancellationInput
): CancellationIntelligence {
  const missingDetails: string[] = [];
  const checklist: CancellationChecklistItem[] = [];

  if (!input.method) {
    missingDetails.push('Exact cancellation method (e.g., account portal, email, or phone).');
  }
  if (
    input.noticePeriodDays === null &&
    (input.noticePeriodHours === null || input.noticePeriodHours === undefined) &&
    !input.noticeSummary
  ) {
    missingDetails.push('Exact cancellation notice window (days/hours prior to billing).');
  }
  if (!input.deadlineOrTrigger) {
    missingDetails.push('Specific cancellation deadline date, cutoff time, or timezone.');
  }
  if (input.stopsRenewalImmediately === null) {
    missingDetails.push('Whether cancellation stops the next renewal immediately.');
  }
  if (input.accessContinuesAfterCancellation === null) {
    missingDetails.push('Whether paid access continues until the end of the billing period after cancelling.');
  }
  if (input.currentPeriodRefundable === null) {
    missingDetails.push('Refund eligibility or prorated refund terms for the current paid period.');
  }

  // Only compute avoidable future cost when the recurring price and renewal exposure are explicitly supported.
  let avoidableNextChargeMinor: number | null = null;
  let avoidableCostCurrency: string | null = null;
  let avoidableCostBasis: string | null = null;

  if (
    input.recurringPrice &&
    input.recurringPrice.amountMinor > 0 &&
    input.recurringPrice.interval !== 'unknown' &&
    input.recurringPrice.interval !== 'one_time' &&
    input.autoRenewal === true &&
    !(input.minimumCommitment && input.minimumCommitment.earlyExitFeeMinor !== null)
  ) {
    avoidableNextChargeMinor = Math.round(input.recurringPrice.amountMinor);
    avoidableCostCurrency = input.recurringPrice.currency.trim().toUpperCase();
    avoidableCostBasis =
      input.trial && input.trial.durationDays
        ? `Cancelling before the ${input.trial.durationDays}-day trial ends avoids the next ${formatIntervalLabel(input.recurringPrice.interval)} charge of ${formatMinorCurrency(avoidableNextChargeMinor, avoidableCostCurrency)}.`
        : `Cancelling in time before the next renewal date avoids the upcoming ${formatIntervalLabel(input.recurringPrice.interval)} charge of ${formatMinorCurrency(avoidableNextChargeMinor, avoidableCostCurrency)}.`;
  } else if (input.minimumCommitment && input.minimumCommitment.earlyExitFeeMinor !== null) {
    avoidableCostBasis =
      'An early-exit fee or minimum commitment applies; avoidable net cost cannot be assumed equal to a single recurring charge.';
  }

  // Build actionable checklist.
  if (input.trial && input.trial.durationDays) {
    checklist.push({
      id: 'cancel-trial-reminder',
      step: `Set a reminder before Day ${input.trial.durationDays} of the trial`,
      detail:
        input.noticePeriodHours && input.noticePeriodHours > 0
          ? `Cancel at least ${input.noticePeriodHours} hour${input.noticePeriodHours === 1 ? '' : 's'} before the trial ends to meet the stated notice requirement.`
          : input.noticePeriodDays && input.noticePeriodDays > 0
            ? `Cancel at least ${input.noticePeriodDays} day${input.noticePeriodDays > 1 ? 's' : ''} before the trial ends to meet the stated notice requirement.`
            : 'The trial converts to a paid charge if not cancelled before the trial ends.',
      priority: 'critical',
      basis: 'calculated',
    });
  }

  checklist.push({
    id: 'cancel-method',
    step: input.method
      ? `Cancel via: ${input.method}`
      : 'Confirm the official cancellation channel before subscribing',
    detail: input.method
      ? 'Keep a timestamped screenshot or confirmation email showing your cancellation request.'
      : NOT_SPECIFIED_TEXT,
    priority: input.method ? 'critical' : 'verify',
    basis: input.method ? 'explicit' : 'missing',
    evidence: input.cancellationEvidence.length > 0 ? input.cancellationEvidence : undefined,
  });

  if (
    input.deadlineOrTrigger ||
    input.noticeSummary ||
    input.noticePeriodDays !== null ||
    (input.noticePeriodHours !== null && input.noticePeriodHours !== undefined)
  ) {
    const timingParts: string[] = [];
    if (input.noticePeriodHours !== null && input.noticePeriodHours !== undefined) {
      timingParts.push(
        `Notice period: ${input.noticePeriodHours} hour${input.noticePeriodHours === 1 ? '' : 's'}.`
      );
    } else if (input.noticePeriodDays !== null) {
      timingParts.push(
        `Notice period: ${input.noticePeriodDays} day${input.noticePeriodDays === 1 ? '' : 's'}.`
      );
    } else if (input.noticeSummary) {
      timingParts.push(input.noticeSummary);
    }
    if (input.deadlineOrTrigger) {
      timingParts.push(`Deadline/trigger: ${input.deadlineOrTrigger}`);
    }
    checklist.push({
      id: 'cancel-timing',
      step: 'Meet the stated cancellation deadline',
      detail: timingParts.join(' '),
      priority: 'critical',
      basis: 'explicit',
      evidence: input.cancellationEvidence.length > 0 ? input.cancellationEvidence : undefined,
    });
  } else {
    checklist.push({
      id: 'cancel-timing',
      step: 'Verify the exact cancellation cutoff time and timezone',
      detail: NOT_SPECIFIED_TEXT,
      priority: 'verify',
      basis: 'missing',
    });
  }

  if (input.prerequisites.length > 0) {
    checklist.push({
      id: 'cancel-prereqs',
      step: 'Complete stated cancellation prerequisites',
      detail: input.prerequisites.join(' • '),
      priority: 'critical',
      basis: 'explicit',
      evidence: input.cancellationEvidence.length > 0 ? input.cancellationEvidence : undefined,
    });
  }

  if (input.minimumCommitment?.durationLabel || input.minimumCommitment?.earlyExitSummary) {
    checklist.push({
      id: 'cancel-commitment',
      step: 'Account for minimum commitment or early-exit terms',
      detail: [
        input.minimumCommitment.durationLabel
          ? `Commitment: ${input.minimumCommitment.durationLabel}.`
          : null,
        input.minimumCommitment.earlyExitSummary ?? null,
      ]
        .filter(Boolean)
        .join(' '),
      priority: 'critical',
      basis: 'explicit',
      evidence:
        input.minimumCommitment.evidence.length > 0
          ? input.minimumCommitment.evidence
          : undefined,
    });
  }

  checklist.push({
    id: 'cancel-renewal-effect',
    step: 'Confirm renewal stops and record your remaining access date',
    detail:
      input.stopsRenewalImmediately === true
        ? input.accessContinuesAfterCancellation === true
          ? 'Cancellation stops future renewals and access continues until the end of the current paid period.'
          : input.accessContinuesAfterCancellation === false
            ? 'Cancellation stops future renewals and access ends immediately rather than at period end.'
            : 'Cancellation stops future renewals; remaining access duration is not specified.'
        : input.stopsRenewalImmediately === false
          ? 'Cancellation may NOT stop the immediately upcoming renewal; check the exact notice window.'
          : NOT_SPECIFIED_TEXT,
    priority: 'recommended',
    basis: input.stopsRenewalImmediately !== null ? 'explicit' : 'missing',
  });

  checklist.push({
    id: 'cancel-refund-expectation',
    step: 'Do not assume a refund unless explicitly written in the terms',
    detail:
      input.currentPeriodRefundable === true
        ? input.refundConditionSummary ??
          'The provided terms describe a refund entitlement; confirm conditions before cancelling.'
        : input.currentPeriodRefundable === false
          ? input.refundConditionSummary ??
            'The provided terms indicate fees paid for the current period are non-refundable.'
          : NOT_SPECIFIED_TEXT,
    priority: 'recommended',
    basis: input.currentPeriodRefundable !== null ? 'explicit' : 'missing',
    evidence: input.refundEvidence.length > 0 ? input.refundEvidence : undefined,
  });

  checklist.push({
    id: 'cancel-proof',
    step: 'Save written confirmation and check your next bank/card statement',
    detail:
      'Retain cancellation confirmation ID, date, and email receipt; verify no unexpected charge posts after the final billing date.',
    priority: 'recommended',
    basis: 'calculated',
  });

  const combinedEvidence: Evidence[] = [...input.cancellationEvidence];
  for (const ev of input.refundEvidence) {
    if (!combinedEvidence.some((existing) => existing.quote === ev.quote)) {
      combinedEvidence.push(ev);
    }
  }

  return {
    method: input.method,
    noticePeriodDays: input.noticePeriodDays,
    noticePeriodHours: input.noticePeriodHours ?? null,
    noticeSummary: input.noticeSummary,
    deadlineOrTrigger: input.deadlineOrTrigger,
    stopsRenewalImmediately: input.stopsRenewalImmediately,
    accessContinuesAfterCancellation: input.accessContinuesAfterCancellation,
    currentPeriodRefundable: input.currentPeriodRefundable,
    refundConditionSummary: input.refundConditionSummary,
    prerequisites: input.prerequisites,
    missingDetails,
    avoidableNextChargeMinor,
    avoidableCostCurrency,
    avoidableCostBasis,
    checklist,
    evidence: combinedEvidence,
  };
}
