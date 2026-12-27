import { z } from 'zod';

export const SeveritySchema = z.enum(['high', 'medium', 'low', 'info']);
export const ConfidenceSchema = z.enum(['high', 'medium', 'low']);
export const BillingIntervalSchema = z.enum([
  'weekly',
  'monthly',
  'quarterly',
  'yearly',
  'one_time',
  'unknown',
]);

export const EvidenceSchema = z.object({
  quote: z.string().min(1).max(1200),
  pageNumber: z.number().int().min(1).max(500).optional(),
  section: z.string().max(160).optional(),
  verified: z.boolean().optional(),
  verificationNote: z.string().max(300).optional(),
});

export const DocumentPageInputSchema = z.object({
  pageNumber: z.number().int().min(1).max(500).nullable(),
  text: z.string().max(150_000),
});

export const AnalyzeRequestSchema = z.object({
  sourceType: z.enum(['text', 'pdf']),
  fileName: z.string().max(260).nullable().optional(),
  pages: z.array(DocumentPageInputSchema).min(1).max(50),
  consentConfirmed: z.literal(true),
});

export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

const RawEvidenceSchema = z.object({
  quote: z.string().describe('Exact verbatim quotation copied character-for-character from the document.'),
  pageNumber: z.number().int().min(1).nullable().describe('1-based page number from the provided page markers, or null for pasted text.'),
  section: z.string().nullable().describe('Clause or section heading if explicitly present, otherwise null.'),
});

const RawPriceTermSchema = z.object({
  label: z.string().describe('Short label such as "Standard monthly plan" or "Introductory offer".'),
  amountMinor: z.number().int().min(0).describe('Integer minor currency units (e.g. 99900 paise for ₹999, 999 cents for $9.99, 1000 for ¥1000).'),
  currency: z.string().min(3).max(6).describe('ISO 4217 currency code such as INR, USD, EUR, GBP, JPY.'),
  interval: BillingIntervalSchema,
  intervalDays: z.number().int().min(1).max(366).nullable().optional().describe('Explicit billing cycle length in days if stated as "every N days" (e.g., 30), otherwise null.'),
  appliesAfterDays: z.number().int().min(0).nullable().describe('Days from signup before this charge starts, or null if not specified.'),
  durationCycles: z.number().int().min(1).nullable().describe('For introductory prices only: number of billing cycles the intro price applies, or null.'),
  durationDays: z.number().int().min(1).nullable().describe('For introductory prices only: total duration in days if stated instead of cycles, or null.'),
  evidence: z.array(RawEvidenceSchema),
});

const RawScheduledPriceChangeSchema = z.object({
  label: z.string(),
  newAmountMinor: z.number().int().min(0),
  currency: z.string().min(3).max(6),
  interval: BillingIntervalSchema,
  effectiveAfterDays: z.number().int().min(1).nullable().describe('Days from subscription start when the new price applies, ONLY if explicitly calculable from stated duration/offset; otherwise null.'),
  effectiveDateText: z.string().nullable().describe('Exact effective date text if mentioned, otherwise null.'),
  noticeDays: z.number().int().min(0).nullable(),
  evidence: z.array(RawEvidenceSchema),
});

export const GeminiExtractionSchema = z.object({
  providerName: z.string().nullable(),
  planName: z.string().nullable(),
  currency: z.string().min(3).max(6).nullable(),

  trial: z
    .object({
      durationDays: z.number().int().min(1).nullable(),
      priceMinor: z.number().int().min(0).nullable(),
      evidence: z.array(RawEvidenceSchema),
    })
    .nullable(),

  introductoryPrice: RawPriceTermSchema.nullable(),
  recurringPrice: RawPriceTermSchema.nullable(),
  oneTimeFees: z.array(RawPriceTermSchema),

  priceChanges: z.array(RawScheduledPriceChangeSchema),

  autoRenewal: z.boolean().nullable(),
  firstChargeAfterDays: z.number().int().min(0).nullable().describe('Days from signup when the first non-trial charge occurs, only if explicitly stated or directly implied by stated trial length.'),
  firstChargeSummary: z.string().nullable(),

  minimumCommitment: z
    .object({
      durationDays: z.number().int().min(1).nullable(),
      durationLabel: z.string().nullable(),
      earlyExitFeeMinor: z.number().int().min(0).nullable(),
      earlyExitCurrency: z.string().min(3).max(6).nullable(),
      earlyExitSummary: z.string().nullable(),
      evidence: z.array(RawEvidenceSchema),
    })
    .nullable(),

  cancellation: z.object({
    summary: z.string().nullable(),
    method: z.string().nullable(),
    noticePeriodDays: z.number().int().min(0).nullable(),
    noticePeriodHours: z.number().int().min(0).nullable().optional().describe('Exact notice requirement in hours if stated in hours (e.g., 24), otherwise null.'),
    noticeSummary: z.string().nullable(),
    deadlineOrTrigger: z.string().nullable(),
    stopsRenewalImmediately: z.boolean().nullable(),
    accessContinuesAfterCancellation: z.boolean().nullable(),
    prerequisites: z.array(z.string()),
    evidence: z.array(RawEvidenceSchema),
  }),

  refund: z.object({
    summary: z.string().nullable(),
    currentPeriodRefundable: z.boolean().nullable(),
    conditionSummary: z.string().nullable(),
    evidence: z.array(RawEvidenceSchema),
  }),

  findings: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      category: z.enum([
        'Free Trial',
        'Introductory Pricing',
        'Recurring Billing',
        'Automatic Renewal',
        'Minimum Commitment',
        'Cancellation',
        'Refund Policy',
        'Additional Fees',
        'Price Increase',
        'Ambiguity',
        'Missing Information',
        'Other',
      ]),
      severity: SeveritySchema,
      explanation: z.string(),
      whyItMatters: z.string(),
      confidence: ConfidenceSchema,
      evidence: z.array(RawEvidenceSchema).min(1),
    })
  ),

  ambiguities: z.array(z.string()),
  missingInformation: z.array(z.string()),
  questionsToAsk: z.array(z.string()),
  assumptions: z.array(z.string()),
});

export type GeminiExtraction = z.infer<typeof GeminiExtractionSchema>;
export type RawEvidence = z.infer<typeof RawEvidenceSchema>;

export const FindingSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: z.string().min(1),
  severity: SeveritySchema,
  explanation: z.string().min(1),
  whyItMatters: z.string().min(1),
  evidence: z.array(EvidenceSchema),
  confidence: ConfidenceSchema,
});

export const PriceTermSchema = z.object({
  label: z.string().min(1),
  amountMinor: z.number().int().min(0),
  currency: z.string().min(3).max(6),
  interval: BillingIntervalSchema,
  intervalDays: z.number().int().min(1).max(366).nullable().optional(),
  appliesAfterDays: z.number().int().min(0).nullable().optional(),
  durationCycles: z.number().int().min(1).nullable().optional(),
  durationDays: z.number().int().min(1).nullable().optional(),
  evidence: z.array(EvidenceSchema),
});

export const SubscriptionAnalysisSchema = z.object({
  providerName: z.string().nullable(),
  planName: z.string().nullable(),
  currency: z.string().nullable(),
  trial: z
    .object({
      durationDays: z.number().int().min(1).nullable(),
      priceMinor: z.number().int().min(0).nullable(),
      evidence: z.array(EvidenceSchema),
    })
    .nullable(),
  introductoryPrice: PriceTermSchema.nullable(),
  recurringPrice: PriceTermSchema.nullable(),
  oneTimeFees: z.array(PriceTermSchema),
  autoRenewal: z.boolean().nullable(),
  firstChargeSummary: z.string().nullable(),
  cancellationSummary: z.string().nullable(),
  refundSummary: z.string().nullable(),
  findings: z.array(FindingSchema),
  projections: z.array(
    z.object({
      months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]),
      totalMinor: z.number().int().min(0).nullable(),
      currency: z.string(),
      breakdown: z.array(z.string()),
      assumptions: z.array(z.string()),
      uncertainties: z.array(z.string()).optional(),
      billingEvents: z
        .array(
          z.object({
            dayOffset: z.number().int().min(0),
            label: z.string(),
            amountMinor: z.number().int().min(0),
            currency: z.string(),
            category: z.enum([
              'trial',
              'one_time',
              'introductory',
              'recurring',
              'price_change',
            ]),
          })
        )
        .optional(),
    })
  ),
  missingInformation: z.array(z.string()),
  assumptions: z.array(z.string()),
});
