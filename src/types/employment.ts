import type {
  AnalysisMeta,
  Evidence,
  Finding,
  VerificationSummary,
} from './subscription.js';

export type CompensationKind = 'guaranteed' | 'conditional' | 'non_cash_benefit';

export interface MoneyItem {
  label: string;
  amountMinor: number;
  currency: string;
  frequency: 'annual' | 'monthly' | 'one_time' | 'unknown';
  kind: CompensationKind;
  conditions: string | null;
  evidence: Evidence[];
}

export interface CompensationBreakdown {
  currency: string | null;
  headlineCtcAnnualMinor: number | null;
  fixedAnnualMinor: number | null;
  variableAnnualMinor: number | null;
  performanceBonusAnnualMinor: number | null;
  joiningBonusMinor: number | null;
  retentionBonusMinor: number | null;
  employerPfAnnualMinor: number | null;
  gratuityAnnualMinor: number | null;
  insuranceAndBenefitsAnnualMinor: number | null;
  monthlyGrossStatedMinor: number | null;
  statedDeductionsMonthlyMinor: number | null;
  lineItems: MoneyItem[];
  evidence: Evidence[];
}

export interface CompensationSummary {
  currency: string;
  headlineCtcAnnualMinor: number | null;
  guaranteedCashAnnualMinor: number | null;
  guaranteedCashMonthlyMinor: number | null;
  fixedAnnualMinor: number | null;
  fixedMonthlyGrossMinor: number | null;
  variableAnnualMinor: number | null;
  variableMonthlyAverageMinor: number | null;
  conditionalBonusesOneTimeMinor: number;
  employerBenefitsAndContribAnnualMinor: number | null;
  unallocatedCtcGapMinor: number | null;
  reconciliationNote: string;
  assumptions: string[];
  uncertainties: string[];
}

export interface TakeHomeAssumptions {
  includeEmployeePf: boolean;
  employeePfAnnualMinor: number | null;
  professionalTaxMonthlyMinor: number;
  incomeTaxAnnualMinor: number | null;
  otherMonthlyDeductionsMinor: number;
  taxRegimeLabel: string;
}

export interface TakeHomeEstimate {
  calculable: boolean;
  currency: string | null;
  monthlyFixedGrossMinor: number | null;
  monthlyEmployeePfMinor: number | null;
  monthlyProfessionalTaxMinor: number | null;
  monthlyIncomeTaxMinor: number | null;
  monthlyOtherDeductionsMinor: number | null;
  estimatedMonthlyTakeHomeMinor: number | null;
  disclaimer: string;
  assumptionsUsed: string[];
  missingInputs: string[];
}

export interface EmploymentObligations {
  probationPeriodDays: number | null;
  probationSummary: string | null;
  noticePeriodDays: number | null;
  noticePeriodProbationDays: number | null;
  noticeSummary: string | null;
  serviceBondDurationDays: number | null;
  serviceBondPenaltyMinor: number | null;
  serviceBondPenaltyCurrency: string | null;
  serviceBondSummary: string | null;
  trainingCostRecoveryMinor: number | null;
  trainingCostRecoverySummary: string | null;
  joiningBonusRepaymentDays: number | null;
  joiningBonusRepaymentSummary: string | null;
  retentionBonusConditions: string | null;
  nonCompeteSummary: string | null;
  nonSolicitationSummary: string | null;
  confidentialitySummary: string | null;
  ipAssignmentSummary: string | null;
  terminationSummary: string | null;
  workLocationSummary: string | null;
  transferClauseSummary: string | null;
  workingHoursSummary: string | null;
  leaveConditionsSummary: string | null;
  evidence: Evidence[];
}

export interface EmploymentAnalysis {
  documentType: 'employment';
  companyName: string | null;
  roleTitle: string | null;
  currency: string | null;
  joiningDateText: string | null;

  compensation: CompensationBreakdown;
  computedCompensation: CompensationSummary | null;
  obligations: EmploymentObligations;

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

export interface EmploymentWhatIfScenario {
  joiningDate: string; // YYYY-MM-DD
  resignationDate: string; // YYYY-MM-DD
  servesFullNotice: boolean;
}

export interface EmploymentWhatIfResult {
  tenureDays: number;
  tenureMonthsApprox: number;
  inProbation: boolean | null;
  bondActive: boolean | null;
  joiningBonusClawbackActive: boolean | null;
  requiredNoticeDays: number | null;
  noticeDaysServedAssumption: number | null;
  estimatedEarnedFixedMinor: number | null;
  estimatedClawbackMinor: number | null;
  estimatedBondPenaltyMinor: number | null;
  estimatedTrainingRecoveryMinor: number | null;
  estimatedNoticeBuyoutMinor: number | null;
  estimatedTotalExitLiabilityMinor: number | null;
  currency: string | null;
  verdictTitle: string;
  explanation: string;
  notes: string[];
  uncertainties: string[];
  basis: 'calculated' | 'uncertain';
}

export interface ComparisonMetricRow {
  label: string;
  offerAValue: string;
  offerBValue: string;
  note: string;
}

export interface EmploymentOfferComparison {
  offerALabel: string;
  offerBLabel: string;
  currencyComparable: boolean;
  higherGuaranteedOffer: 'A' | 'B' | 'tie' | 'inconclusive';
  guaranteedDiffAnnualMinor: number | null;
  higherHeadlineCtcOffer: 'A' | 'B' | 'tie' | 'inconclusive';
  headlineCtcDiffAnnualMinor: number | null;
  summary: string;
  rows: ComparisonMetricRow[];
  caveats: string[];
}
