import type {
  DocumentPage,
  MinimumCommitment,
  PriceTerm,
  ScheduledPriceChange,
  SubscriptionAnalysis,
} from '../src/types/subscription.js';
import {
  buildCancellationIntelligence,
  NOT_SPECIFIED_TEXT,
} from '../src/lib/cancellationEngine.js';
import { calculateProjections } from '../src/lib/costCalculator.js';
import {
  createEvidenceVerifier,
  verifyAndPartitionFindings,
} from '../src/lib/evidenceValidator.js';
import type { GeminiExtraction } from '../src/lib/schemas.js';

export interface PipelineMeta {
  sourceType: 'text' | 'pdf';
  fileName: string | null;
}

function normalizeCurrency(code: string | null | undefined): string | null {
  if (!code) return null;
  const cleaned = code.trim().toUpperCase();
  return cleaned.length >= 3 ? cleaned : null;
}

export function assembleSubscriptionAnalysis(
  extraction: GeminiExtraction,
  pages: DocumentPage[],
  meta: PipelineMeta
): SubscriptionAnalysis {
  const isPaginatedPdf = meta.sourceType === 'pdf';
  const verifier = createEvidenceVerifier(pages, isPaginatedPdf);

  const missingInformation = [...extraction.missingInformation];
  const assumptions = [...extraction.assumptions];

  // Verify trial evidence.
  const trial = extraction.trial
    ? {
        durationDays: extraction.trial.durationDays,
        priceMinor: extraction.trial.priceMinor,
        evidence: verifier.verifyList(extraction.trial.evidence),
      }
    : null;
  if (trial && trial.evidence.length === 0) {
    assumptions.push(
      'Trial details were extracted without a verbatim matched quote; confirm directly in the original terms.'
    );
  }

  // Helper to verify price terms.
  const verifyPriceTerm = (
    raw: GeminiExtraction['recurringPrice']
  ): PriceTerm | null => {
    if (!raw) return null;
    const verifiedEvidence = verifier.verifyList(raw.evidence);
    if (verifiedEvidence.length === 0) {
      assumptions.push(
        `Price term "${raw.label}" could not be linked to an exact verbatim quote in the source text; verify it manually.`
      );
    }
    return {
      label: raw.label.trim(),
      amountMinor: Math.round(raw.amountMinor),
      currency: raw.currency.trim().toUpperCase(),
      interval: raw.interval,
      intervalDays: raw.intervalDays ?? null,
      appliesAfterDays: raw.appliesAfterDays,
      durationCycles: raw.durationCycles,
      durationDays: raw.durationDays,
      evidence: verifiedEvidence,
    };
  };

  const introductoryPrice = verifyPriceTerm(extraction.introductoryPrice);
  const recurringPrice = verifyPriceTerm(extraction.recurringPrice);
  const oneTimeFees = extraction.oneTimeFees
    .map((fee) => verifyPriceTerm(fee))
    .filter((fee): fee is PriceTerm => fee !== null);

  const priceChanges: ScheduledPriceChange[] = extraction.priceChanges.map((pc) => ({
    label: pc.label.trim(),
    newAmountMinor: Math.round(pc.newAmountMinor),
    currency: pc.currency.trim().toUpperCase(),
    interval: pc.interval,
    effectiveAfterDays: pc.effectiveAfterDays,
    effectiveDateText: pc.effectiveDateText,
    noticeDays: pc.noticeDays,
    evidence: verifier.verifyList(pc.evidence),
  }));

  const minimumCommitment: MinimumCommitment | null = extraction.minimumCommitment
    ? {
        durationDays: extraction.minimumCommitment.durationDays,
        durationLabel: extraction.minimumCommitment.durationLabel,
        earlyExitFeeMinor: extraction.minimumCommitment.earlyExitFeeMinor,
        earlyExitCurrency: normalizeCurrency(
          extraction.minimumCommitment.earlyExitCurrency
        ),
        earlyExitSummary: extraction.minimumCommitment.earlyExitSummary,
        evidence: verifier.verifyList(extraction.minimumCommitment.evidence),
      }
    : null;

  const cancellationEvidence = verifier.verifyList(extraction.cancellation.evidence);
  const refundEvidence = verifier.verifyList(extraction.refund.evidence);

  // Partition findings so unverified quotations NEVER appear as verified findings.
  const { verifiedFindings, unverifiedFindings } = verifyAndPartitionFindings(
    extraction.findings,
    verifier
  );

  const primaryCurrency =
    normalizeCurrency(extraction.currency) ??
    recurringPrice?.currency ??
    introductoryPrice?.currency ??
    oneTimeFees[0]?.currency ??
    null;

  // Deterministic TypeScript arithmetic — never computed by AI.
  const projections = calculateProjections({
    currency: primaryCurrency,
    trial: trial
      ? { durationDays: trial.durationDays, priceMinor: trial.priceMinor }
      : null,
    introductoryPrice,
    recurringPrice,
    oneTimeFees,
    priceChanges,
    autoRenewal: extraction.autoRenewal,
    firstChargeAfterDays: extraction.firstChargeAfterDays,
    minimumCommitment,
  });

  // Deterministic cancellation checklist & avoidable future cost calculation.
  const cancellation = buildCancellationIntelligence({
    autoRenewal: extraction.autoRenewal,
    trial: trial
      ? { durationDays: trial.durationDays, priceMinor: trial.priceMinor }
      : null,
    recurringPrice,
    minimumCommitment,
    method: extraction.cancellation.method,
    noticePeriodDays: extraction.cancellation.noticePeriodDays,
    noticePeriodHours: extraction.cancellation.noticePeriodHours ?? null,
    noticeSummary: extraction.cancellation.noticeSummary,
    deadlineOrTrigger: extraction.cancellation.deadlineOrTrigger,
    stopsRenewalImmediately: extraction.cancellation.stopsRenewalImmediately,
    accessContinuesAfterCancellation:
      extraction.cancellation.accessContinuesAfterCancellation,
    prerequisites: extraction.cancellation.prerequisites,
    cancellationEvidence,
    currentPeriodRefundable: extraction.refund.currentPeriodRefundable,
    refundConditionSummary: extraction.refund.conditionSummary,
    refundEvidence,
  });

  // Surface key missing terms explicitly.
  const cancellationSummary =
    extraction.cancellation.summary?.trim() || NOT_SPECIFIED_TEXT;
  const refundSummary = extraction.refund.summary?.trim() || NOT_SPECIFIED_TEXT;
  const firstChargeSummary =
    extraction.firstChargeSummary?.trim() || NOT_SPECIFIED_TEXT;

  if (cancellationSummary === NOT_SPECIFIED_TEXT) {
    missingInformation.push('Cancellation requirements and deadline are not specified.');
  }
  if (refundSummary === NOT_SPECIFIED_TEXT) {
    missingInformation.push('Refund eligibility or restrictions are not specified.');
  }
  if (extraction.autoRenewal === null) {
    missingInformation.push('Whether the subscription renews automatically is not specified.');
  }

  const verificationSummary = verifier.getSummary();
  if (verificationSummary.excludedFindings > 0) {
    assumptions.push(
      `${verificationSummary.excludedFindings} AI-suggested finding${verificationSummary.excludedFindings === 1 ? ' was' : 's were'} excluded from verified findings because no matching verbatim quote could be found in the source document.`
    );
  }

  const dedupe = (items: string[]): string[] =>
    Array.from(new Set(items.map((item) => item.trim()).filter(Boolean)));

  const charCount = pages.reduce((acc, p) => acc + p.text.length, 0);

  return {
    providerName: extraction.providerName,
    planName: extraction.planName,
    currency: primaryCurrency,
    trial,
    introductoryPrice,
    recurringPrice,
    oneTimeFees,
    autoRenewal: extraction.autoRenewal,
    firstChargeSummary,
    cancellationSummary,
    refundSummary,
    findings: verifiedFindings,
    projections,
    missingInformation: dedupe(missingInformation),
    assumptions: dedupe(assumptions),
    analysisSource: 'live',
    meta: {
      sourceType: meta.sourceType,
      fileName: meta.fileName,
      pageCount: isPaginatedPdf ? pages.length : null,
      characterCount: charCount,
      analyzedAt: new Date().toISOString(),
      disclaimer:
        'Decision intelligence summary generated from your provided text using Google Gemini with server-side quotation verification and deterministic minor-unit arithmetic. Not legal or financial advice.',
    },
    firstChargeAfterDays: extraction.firstChargeAfterDays,
    minimumCommitment,
    priceChanges,
    cancellation,
    ambiguities: dedupe(extraction.ambiguities),
    questionsToAsk: dedupe(extraction.questionsToAsk),
    unverifiedFindings,
    verificationSummary,
  };
}
