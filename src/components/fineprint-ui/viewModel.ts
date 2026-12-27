import type {
  BillingEvent,
  SubscriptionAnalysis,
} from '@/types/subscription';
import {
  formatIntervalAdjective,
  formatIntervalLabel,
  formatMinorCurrency,
  getMinorUnitFactor,
} from '@/lib/formatters';

/* The ONLY file that depends on the shape of SubscriptionAnalysis.
   Mapped directly from FinePrint's real SubscriptionAnalysis payload. */
export interface ReportView {
  provider?: string;
  plan?: string;
  currency?: string;
  status?: string;
  summary?: {
    trialPeriod?: string;
    introductoryAmount?: number;
    recurringPrice?: number;
    billingFrequency?: string;
    autoRenewal?: string;
    firstPayment?: string;
  };
  findings?: {
    title: string;
    severity: string;
    explanation: string;
    whyItMatters?: string;
    quote?: string;
    page?: number;
    confidence?: string;
  }[];
  projections?: {
    months: number;
    total?: number;
    breakdown?: { label: string; amount: number }[];
    assumptions?: string[];
  }[];
  cancellation?: {
    method?: string;
    noticePeriod?: string;
    deadline?: string;
    autoRenewal?: string;
    refunds?: string;
    accessAfter?: string;
    missing?: string[];
    checklist?: string[];
  };
  questions?: string[];
  unknowns?: string[];
}

function toMajorUnits(
  amountMinor: number | null | undefined,
  currency: string | null | undefined
): number | undefined {
  if (amountMinor === null || amountMinor === undefined || !Number.isFinite(amountMinor)) {
    return undefined;
  }
  const factor = getMinorUnitFactor(currency);
  return Math.round(amountMinor) / factor;
}

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function formatAutoRenewal(value: boolean | null): string {
  if (value === true) return 'Yes — renews automatically';
  if (value === false) return 'No — does not renew automatically';
  return 'Not specified in the provided terms.';
}

function groupBillingEvents(
  events: BillingEvent[],
  currency: string
): { label: string; amount: number }[] {
  const trialEvents = events.filter((e) => e.category === 'trial');
  const oneTimeEvents = events.filter((e) => e.category === 'one_time');
  const introEvents = events.filter((e) => e.category === 'introductory');
  const regularEvents = events.filter((e) => e.category === 'recurring');
  const priceChangeEvents = events.filter((e) => e.category === 'price_change');

  const rows: { label: string; amount: number }[] = [];

  for (const ev of trialEvents) {
    rows.push({
      label: `Trial (${ev.label})`,
      amount: toMajorUnits(ev.amountMinor, currency) ?? 0,
    });
  }
  for (const ev of oneTimeEvents) {
    rows.push({
      label: `${ev.label} (one-time)`,
      amount: toMajorUnits(ev.amountMinor, currency) ?? 0,
    });
  }
  if (introEvents.length > 0) {
    const sumMinor = introEvents.reduce((acc, e) => acc + e.amountMinor, 0);
    rows.push({
      label: `${introEvents.length} introductory charge${introEvents.length > 1 ? 's' : ''}`,
      amount: toMajorUnits(sumMinor, currency) ?? 0,
    });
  }
  if (regularEvents.length > 0) {
    const sumMinor = regularEvents.reduce((acc, e) => acc + e.amountMinor, 0);
    rows.push({
      label: `${regularEvents.length} recurring charge${regularEvents.length > 1 ? 's' : ''}`,
      amount: toMajorUnits(sumMinor, currency) ?? 0,
    });
  }
  if (priceChangeEvents.length > 0) {
    const sumMinor = priceChangeEvents.reduce((acc, e) => acc + e.amountMinor, 0);
    rows.push({
      label: `${priceChangeEvents.length} post-increase charge${priceChangeEvents.length > 1 ? 's' : ''}`,
      amount: toMajorUnits(sumMinor, currency) ?? 0,
    });
  }

  return rows;
}

function dedupe(items: Array<string | undefined | null>): string[] {
  return Array.from(
    new Set(
      items
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
    )
  );
}

export function toReportView(a: SubscriptionAnalysis): ReportView {
  const currency =
    a.currency?.trim().toUpperCase() ||
    a.recurringPrice?.currency?.trim().toUpperCase() ||
    a.introductoryPrice?.currency?.trim().toUpperCase() ||
    undefined;

  const isDemo = a.analysisSource === 'demo';
  const status = isDemo
    ? 'Sample Analysis (Demo Mode — fictional FocusFlow Premium terms, no API key)'
    : a.verificationSummary
      ? `Complete (${a.verificationSummary.verifiedQuotes}/${a.verificationSummary.totalQuotesChecked} quotes verified verbatim)`
      : 'Complete';

  const trialPeriod = a.trial
    ? a.trial.durationDays !== null
      ? `${a.trial.durationDays} day${a.trial.durationDays === 1 ? '' : 's'} (${formatMinorCurrency(a.trial.priceMinor ?? 0, currency, { trimZeroFraction: true })})`
      : 'Trial mentioned (duration not specified)'
    : 'None stated';

  const billingFrequency = a.recurringPrice
    ? a.recurringPrice.intervalDays
      ? `Every ${a.recurringPrice.intervalDays} days`
      : a.recurringPrice.interval === 'unknown'
        ? 'Not specified'
        : capitalize(formatIntervalAdjective(a.recurringPrice.interval))
    : undefined;

  const autoRenewalText = formatAutoRenewal(a.autoRenewal);

  const findings = a.findings.map((f) => {
    const primaryEvidence = f.evidence[0];
    const combinedQuote =
      f.evidence.length > 1
        ? f.evidence.map((ev) => ev.quote).join('\n\n')
        : primaryEvidence?.quote;

    return {
      title: f.title,
      severity: f.severity,
      explanation: f.explanation,
      whyItMatters: f.whyItMatters,
      quote: combinedQuote,
      page: primaryEvidence?.pageNumber,
      confidence: f.confidence,
    };
  });

  const projections = a.projections.map((p) => {
    const projCurrency = p.currency !== 'UNKNOWN' ? p.currency : currency;
    const total =
      p.totalMinor !== null && projCurrency
        ? toMajorUnits(p.totalMinor, projCurrency)
        : undefined;

    const groupedRows =
      p.billingEvents && p.billingEvents.length > 0 && projCurrency
        ? groupBillingEvents(p.billingEvents, projCurrency)
        : [];

    const fallbackNotes = groupedRows.length === 0 ? p.breakdown : [];

    return {
      months: p.months,
      total,
      breakdown: groupedRows,
      assumptions: dedupe([
        ...fallbackNotes,
        ...(p.uncertainties ?? []),
        ...p.assumptions,
      ]),
    };
  });

  const c = a.cancellation;
  const noticePeriod =
    c?.noticePeriodHours !== null && c?.noticePeriodHours !== undefined
      ? `At least ${c.noticePeriodHours} hour${c.noticePeriodHours === 1 ? '' : 's'} before next billing`
      : c?.noticePeriodDays !== null && c?.noticePeriodDays !== undefined
        ? `${c.noticePeriodDays} day${c.noticePeriodDays === 1 ? '' : 's'} before billing`
        : c?.noticeSummary ?? undefined;

  const accessAfter =
    c?.accessContinuesAfterCancellation === true
      ? 'Access continues through the end of the current paid period'
      : c?.accessContinuesAfterCancellation === false
        ? 'Access ends immediately upon cancellation'
        : undefined;

  const cancelAutoRenewalParts = [autoRenewalText];
  if (c?.stopsRenewalImmediately === true) {
    cancelAutoRenewalParts.push('Cancellation stops future renewals.');
  } else if (c?.stopsRenewalImmediately === false) {
    cancelAutoRenewalParts.push('Cancellation may not stop the immediately upcoming renewal.');
  }

  const checklist = c?.checklist?.map((item) =>
    item.detail ? `${item.step} — ${item.detail}` : item.step
  );

  const enrichedChecklist =
    checklist && checklist.length > 0 && c?.avoidableCostBasis
      ? [`Avoidable cost note: ${c.avoidableCostBasis}`, ...checklist]
      : checklist;

  const unverifiedNote =
    a.unverifiedFindings && a.unverifiedFindings.length > 0
      ? `${a.unverifiedFindings.length} AI observation${a.unverifiedFindings.length === 1 ? ' was' : 's were'} excluded from verified findings because no exact quote matched the source document.`
      : null;

  const introNote =
    a.introductoryPrice && a.introductoryPrice.interval !== 'unknown'
      ? `Introductory price applies for ${
          a.introductoryPrice.durationDays
            ? `${a.introductoryPrice.durationDays}-day period`
            : `${formatIntervalLabel(a.introductoryPrice.interval)}`
        }${
          a.introductoryPrice.durationCycles
            ? ` (${a.introductoryPrice.durationCycles} cycle${a.introductoryPrice.durationCycles > 1 ? 's' : ''})`
            : ''
        }.`
      : null;

  return {
    provider: a.providerName ?? undefined,
    plan: a.planName ?? undefined,
    currency,
    status,
    summary: {
      trialPeriod,
      introductoryAmount: a.introductoryPrice
        ? toMajorUnits(a.introductoryPrice.amountMinor, a.introductoryPrice.currency)
        : undefined,
      recurringPrice: a.recurringPrice
        ? toMajorUnits(a.recurringPrice.amountMinor, a.recurringPrice.currency)
        : undefined,
      billingFrequency,
      autoRenewal: autoRenewalText,
      firstPayment: a.firstChargeSummary ?? undefined,
    },
    findings,
    projections,
    cancellation: {
      method: c?.method ?? a.cancellationSummary ?? undefined,
      noticePeriod,
      deadline: c?.deadlineOrTrigger ?? undefined,
      autoRenewal: cancelAutoRenewalParts.join(' '),
      refunds: c?.refundConditionSummary ?? a.refundSummary ?? undefined,
      accessAfter,
      missing: dedupe([...(c?.missingDetails ?? [])]),
      checklist: enrichedChecklist,
    },
    questions: dedupe([...(a.questionsToAsk ?? [])]),
    unknowns: dedupe([
      ...a.missingInformation,
      ...(a.ambiguities ?? []),
      ...(a.oneTimeFees.length > 0
        ? [
            `One-time fees itemized: ${a.oneTimeFees
              .map((fee) => `${fee.label} (${formatMinorCurrency(fee.amountMinor, fee.currency)})`)
              .join(', ')}.`,
          ]
        : []),
      introNote,
      unverifiedNote,
    ]),
  };
}
