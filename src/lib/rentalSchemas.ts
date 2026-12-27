import { z } from 'zod';
import { ConfidenceSchema, SeveritySchema } from './schemas.js';

const RawEvidenceSchema = z.object({
  quote: z.string().describe('Exact verbatim quotation copied character-for-character from the document.'),
  pageNumber: z.number().int().min(1).nullable().describe('1-based page number from [PAGE N] markers, or null for pasted text.'),
  section: z.string().nullable().describe('Clause or section heading if explicitly present, otherwise null.'),
});

export const RentalExtractionSchema = z.object({
  propertyLabel: z.string().nullable(),
  landlordName: z.string().nullable(),
  tenantName: z.string().nullable(),
  currency: z.string().min(3).max(6).nullable(),

  financials: z.object({
    monthlyRentMinor: z.number().int().min(0).nullable().describe('Monthly base rent in integer minor currency units (e.g. ₹15,000 -> 1500000 paise).'),
    securityDepositMinor: z.number().int().min(0).nullable(),
    advanceRentMinor: z.number().int().min(0).nullable(),
    advanceRentMonths: z.number().int().min(0).max(24).nullable(),
    monthlyMaintenanceMinor: z.number().int().min(0).nullable(),
    maintenanceIncludedInRent: z.boolean().nullable(),
    annualEscalationPercent: z.number().min(0).max(100).nullable().describe('Annual rent escalation percentage if explicitly stated (e.g. 5 for 5%).'),
    escalationSummary: z.string().nullable(),
    paymentDueDayOfMonth: z.number().int().min(1).max(31).nullable(),
    paymentDueSummary: z.string().nullable(),
    latePaymentPenaltySummary: z.string().nullable(),
    utilityResponsibilitiesSummary: z.string().nullable(),
    brokerageFeeMinor: z.number().int().min(0).nullable(),
    otherUpfrontFeesMinor: z.number().int().min(0).nullable(),
    additionalFeesSummary: z.string().nullable(),
    evidence: z.array(RawEvidenceSchema),
  }),

  tenancy: z.object({
    startDateText: z.string().nullable(),
    endDateText: z.string().nullable(),
    agreementDurationMonths: z.number().int().min(1).max(120).nullable(),
    lockInMonths: z.number().int().min(0).max(60).nullable(),
    lockInSummary: z.string().nullable(),
    noticePeriodMonths: z.number().int().min(0).max(24).nullable(),
    noticePeriodDays: z.number().int().min(0).max(365).nullable(),
    noticeSummary: z.string().nullable(),
    renewalSummary: z.string().nullable(),
    terminationSummary: z.string().nullable(),
    earlyTerminationPenaltyMinor: z.number().int().min(0).nullable(),
    earlyTerminationPenaltyMonths: z.number().int().min(0).max(24).nullable(),
    sublettingSummary: z.string().nullable(),
    occupancyAndGuestSummary: z.string().nullable(),
    petPolicySummary: z.string().nullable(),
    maintenanceResponsibilitiesSummary: z.string().nullable(),
    repairResponsibilitiesSummary: z.string().nullable(),
    paintingAndCleaningSummary: z.string().nullable(),
    paintingDeductionMinor: z.number().int().min(0).nullable(),
    paintingDeductionMonths: z.number().min(0).max(6).nullable(),
    evidence: z.array(RawEvidenceSchema),
  }),

  deposit: z.object({
    depositAmountMinor: z.number().int().min(0).nullable(),
    refundConditionsSummary: z.string().nullable(),
    permittedDeductions: z.array(z.string()),
    propertyDamageSummary: z.string().nullable(),
    inspectionRequirementsSummary: z.string().nullable(),
    refundDeadlineDays: z.number().int().min(0).max(365).nullable(),
    refundDeadlineSummary: z.string().nullable(),
    disputeResolutionSummary: z.string().nullable(),
    evidence: z.array(RawEvidenceSchema),
  }),

  findings: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      category: z.enum([
        'Rent & Payments',
        'Security Deposit',
        'Lock-in & Notice',
        'Escalation',
        'Maintenance & Repairs',
        'Painting & Deductions',
        'Restrictions',
        'Termination & Disputes',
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

export type RentalExtraction = z.infer<typeof RentalExtractionSchema>;
