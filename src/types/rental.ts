import type {
  AnalysisMeta,
  Evidence,
  Finding,
  VerificationSummary,
} from './subscription.js';

export interface RentalFinancialTerms {
  currency: string | null;
  monthlyRentMinor: number | null;
  securityDepositMinor: number | null;
  advanceRentMinor: number | null;
  advanceRentMonths: number | null;
  monthlyMaintenanceMinor: number | null;
  maintenanceIncludedInRent: boolean | null;
  annualEscalationPercent: number | null;
  escalationSummary: string | null;
  paymentDueDayOfMonth: number | null;
  paymentDueSummary: string | null;
  latePaymentPenaltySummary: string | null;
  utilityResponsibilitiesSummary: string | null;
  brokerageFeeMinor: number | null;
  additionalFeesSummary: string | null;
  otherUpfrontFeesMinor: number | null;
  evidence: Evidence[];
}

export interface TenancyConditions {
  startDateText: string | null;
  endDateText: string | null;
  agreementDurationMonths: number | null;
  lockInMonths: number | null;
  lockInSummary: string | null;
  noticePeriodMonths: number | null;
  noticePeriodDays: number | null;
  noticeSummary: string | null;
  renewalSummary: string | null;
  terminationSummary: string | null;
  earlyTerminationPenaltyMinor: number | null;
  earlyTerminationPenaltyMonths: number | null;
  sublettingSummary: string | null;
  occupancyAndGuestSummary: string | null;
  petPolicySummary: string | null;
  maintenanceResponsibilitiesSummary: string | null;
  repairResponsibilitiesSummary: string | null;
  paintingAndCleaningSummary: string | null;
  paintingDeductionMinor: number | null;
  paintingDeductionMonths: number | null;
  evidence: Evidence[];
}

export interface SecurityDepositTerms {
  depositAmountMinor: number | null;
  refundConditionsSummary: string | null;
  permittedDeductions: string[];
  propertyDamageSummary: string | null;
  inspectionRequirementsSummary: string | null;
  refundDeadlineDays: number | null;
  refundDeadlineSummary: string | null;
  disputeResolutionSummary: string | null;
  evidence: Evidence[];
}

export interface RentalCostProjection {
  currency: string;
  monthlyRentMinor: number;
  monthlyMaintenanceMinor: number;
  totalMonthlyHousingMinor: number;
  initialUpfrontMinor: number;
  initialUpfrontBreakdown: { label: string; amountMinor: number }[];
  totalSixMonthsRentAndMaintMinor: number;
  totalTwelveMonthsRentAndMaintMinor: number;
  yearTwoMonthlyRentWithEscalationMinor: number | null;
  yearTwoAnnualEscalationImpactMinor: number | null;
  totalTwentyFourMonthsEstimatedMinor: number | null;
  assumptions: string[];
  uncertainties: string[];
}

export interface RentalAnalysis {
  documentType: 'rental';
  propertyLabel: string | null;
  landlordName: string | null;
  tenantName: string | null;
  currency: string | null;

  financials: RentalFinancialTerms;
  tenancy: TenancyConditions;
  deposit: SecurityDepositTerms;
  computedCosts: RentalCostProjection | null;

  findings: Finding[];
  missingInformation: string[];
  assumptions: string[];
  ambiguities: string[];
  questionsToAsk: string[];
  itemsRequiringProfessionalReview: string[];

  analysisSource: 'live' | 'demo';
  meta: AnalysisMeta;
  unverifiedFindings: Finding[];
  verificationSummary: VerificationSummary;
}

export interface RentalExitScenario {
  moveOutMonth: number; // Months lived in property (1..36)
  givesFullNotice: boolean;
  assumedDamageDeductionMinor: number;
}

export interface RentalExitResult {
  currency: string | null;
  moveOutMonth: number;
  inLockIn: boolean | null;
  remainingLockInMonths: number;
  rentPaidThroughMoveOutMinor: number | null;
  remainingLockInObligationMinor: number | null;
  noticeShortfallMonths: number;
  noticeObligationMinor: number | null;
  earlyTerminationPenaltyMinor: number | null;
  contractualPaintingDeductionMinor: number | null;
  assumedDamageDeductionMinor: number;
  totalEstimatedExitCostMinor: number | null;
  securityDepositHeldMinor: number | null;
  estimatedRefundableDepositMinor: number | null;
  estimatedAdditionalOutOfPocketMinor: number | null;
  verdictTitle: string;
  explanation: string;
  guaranteedVsEstimatedNote: string;
  uncertainties: string[];
  basis: 'calculated' | 'uncertain';
}

export interface RentalComparisonRow {
  label: string;
  agreementAValue: string;
  agreementBValue: string;
  changed: boolean;
  note: string;
}

export interface RentalAgreementComparison {
  agreementALabel: string;
  agreementBLabel: string;
  currencyComparable: boolean;
  monthlyRentDiffMinor: number | null;
  depositDiffMinor: number | null;
  upfrontDiffMinor: number | null;
  summary: string;
  rows: RentalComparisonRow[];
  caveats: string[];
}
