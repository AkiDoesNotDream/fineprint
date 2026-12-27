import { z } from 'zod';
import {
  ConfidenceSchema,
  DocumentPageInputSchema,
  SeveritySchema,
} from './schemas.js';

const RawEvidenceSchema = z.object({
  quote: z.string().describe('Exact verbatim quotation copied character-for-character from the document.'),
  pageNumber: z.number().int().min(1).nullable().describe('1-based page number from [PAGE N] markers, or null for pasted text.'),
  section: z.string().nullable().describe('Clause or section heading if explicitly present, otherwise null.'),
});

const RawMoneyItemSchema = z.object({
  label: z.string(),
  amountMinor: z.number().int().min(0).describe('Integer minor currency units (e.g. ₹6,00,000 -> 60000000 paise).'),
  currency: z.string().min(3).max(6),
  frequency: z.enum(['annual', 'monthly', 'one_time', 'unknown']),
  kind: z.enum(['guaranteed', 'conditional', 'non_cash_benefit']),
  conditions: z.string().nullable(),
  evidence: z.array(RawEvidenceSchema),
});

export const EmploymentExtractionSchema = z.object({
  companyName: z.string().nullable(),
  roleTitle: z.string().nullable(),
  currency: z.string().min(3).max(6).nullable(),
  joiningDateText: z.string().nullable(),

  compensation: z.object({
    headlineCtcAnnualMinor: z.number().int().min(0).nullable().describe('Total advertised annual CTC in minor units, or null.'),
    fixedAnnualMinor: z.number().int().min(0).nullable().describe('Annual fixed cash compensation (excluding employer PF/gratuity/benefits if broken out separately) in minor units, or null.'),
    variableAnnualMinor: z.number().int().min(0).nullable().describe('Annual variable pay / target bonus in minor units, or null.'),
    performanceBonusAnnualMinor: z.number().int().min(0).nullable().describe('Annual performance bonus if separate from variable pay, or null.'),
    joiningBonusMinor: z.number().int().min(0).nullable(),
    retentionBonusMinor: z.number().int().min(0).nullable(),
    employerPfAnnualMinor: z.number().int().min(0).nullable(),
    gratuityAnnualMinor: z.number().int().min(0).nullable(),
    insuranceAndBenefitsAnnualMinor: z.number().int().min(0).nullable().describe('Annual non-cash benefits, medical insurance, or bundled employer contributions if stated as a single figure.'),
    monthlyGrossStatedMinor: z.number().int().min(0).nullable(),
    statedDeductionsMonthlyMinor: z.number().int().min(0).nullable(),
    lineItems: z.array(RawMoneyItemSchema),
    evidence: z.array(RawEvidenceSchema),
  }),

  obligations: z.object({
    probationPeriodDays: z.number().int().min(0).nullable(),
    probationSummary: z.string().nullable(),
    noticePeriodDays: z.number().int().min(0).nullable(),
    noticePeriodProbationDays: z.number().int().min(0).nullable(),
    noticeSummary: z.string().nullable(),
    serviceBondDurationDays: z.number().int().min(0).nullable(),
    serviceBondPenaltyMinor: z.number().int().min(0).nullable(),
    serviceBondPenaltyCurrency: z.string().min(3).max(6).nullable(),
    serviceBondSummary: z.string().nullable(),
    trainingCostRecoveryMinor: z.number().int().min(0).nullable(),
    trainingCostRecoverySummary: z.string().nullable(),
    joiningBonusRepaymentDays: z.number().int().min(0).nullable().describe('Duration in days from joining during which joining bonus must be repaid if resigning (e.g. 1 year -> 365).'),
    joiningBonusRepaymentSummary: z.string().nullable(),
    retentionBonusConditions: z.string().nullable(),
    nonCompeteSummary: z.string().nullable(),
    nonSolicitationSummary: z.string().nullable(),
    confidentialitySummary: z.string().nullable(),
    ipAssignmentSummary: z.string().nullable(),
    terminationSummary: z.string().nullable(),
    workLocationSummary: z.string().nullable(),
    transferClauseSummary: z.string().nullable(),
    workingHoursSummary: z.string().nullable(),
    leaveConditionsSummary: z.string().nullable(),
    evidence: z.array(RawEvidenceSchema),
  }),

  findings: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      category: z.enum([
        'Compensation',
        'Variable & Bonus',
        'Benefits & PF',
        'Probation',
        'Notice Period',
        'Bond & Repayment',
        'Non-Compete & IP',
        'Termination',
        'Location & Hours',
        'Leave Policy',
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
  itemsRequiringProfessionalReview: z.array(z.string()),
  assumptions: z.array(z.string()),
});

export type EmploymentExtraction = z.infer<typeof EmploymentExtractionSchema>;

export const MultiAnalyzeRequestSchema = z.object({
  documentType: z
    .enum(['subscription', 'employment', 'rental'])
    .optional()
    .default('subscription'),
  sourceType: z.enum(['text', 'pdf']),
  fileName: z.string().max(260).nullable().optional(),
  pages: z.array(DocumentPageInputSchema).min(1).max(50),
  consentConfirmed: z.literal(true),
});

export type MultiAnalyzeRequest = z.infer<typeof MultiAnalyzeRequestSchema>;
