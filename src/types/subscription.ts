export type Severity = 'high' | 'medium' | 'low' | 'info';

export type Confidence = 'high' | 'medium' | 'low';

export type BillingInterval =
  | 'weekly'
  | 'monthly'
  | 'quarterly'
  | 'yearly'
  | 'one_time'
  | 'unknown';

export type AnalyzerStage =
  | 'idle'
  | 'extracting'
  | 'analyzing'
  | 'complete'
  | 'error';

export type SourceType = 'text' | 'pdf' | 'demo';

export interface Evidence {
  quote: string;
  pageNumber?: number;
  section?: string;
  /** Optional metadata added by FinePrint's deterministic evidence validator. */
  verified?: boolean;
  verificationNote?: string;
}

export interface Finding {
  id: string;
  title: string;
  category: string;
  severity: Severity;
  explanation: string;
  whyItMatters: string;
  evidence: Evidence[];
  confidence: Confidence;
}

export interface PriceTerm {
  label: string;
  amountMinor: number;
  currency: string;
  interval: BillingInterval;
  /** Optional explicit cycle length in days (e.g., 30 for "every 30 days"). */
  intervalDays?: number | null;
  appliesAfterDays?: number | null;
  /** Optional cycle/duration metadata for introductory pricing calculations. */
  durationCycles?: number | null;
  durationDays?: number | null;
  evidence: Evidence[];
}

export interface ScheduledPriceChange {
  label: string;
  newAmountMinor: number;
  currency: string;
  interval: BillingInterval;
  /** Days from subscription start when the new price takes effect, if explicitly stated. */
  effectiveAfterDays: number | null;
  /** Raw stated effective date text (e.g., "1 April 2027"), if explicitly stated. */
  effectiveDateText: string | null;
  noticeDays: number | null;
  evidence: Evidence[];
}

export interface BillingEvent {
  dayOffset: number;
  label: string;
  amountMinor: number;
  currency: string;
  category: 'trial' | 'one_time' | 'introductory' | 'recurring' | 'price_change';
}

export interface Projection {
  months: 1 | 3 | 6 | 12;
  totalMinor: number | null;
  currency: string;
  breakdown: string[];
  assumptions: string[];
  uncertainties?: string[];
  billingEvents?: BillingEvent[];
}

export interface MinimumCommitment {
  durationDays: number | null;
  durationLabel: string | null;
  earlyExitFeeMinor: number | null;
  earlyExitCurrency: string | null;
  earlyExitSummary: string | null;
  evidence: Evidence[];
}

export interface CancellationChecklistItem {
  id: string;
  step: string;
  detail: string;
  priority: 'critical' | 'recommended' | 'verify';
  basis: 'explicit' | 'calculated' | 'missing';
  evidence?: Evidence[];
}

export interface CancellationIntelligence {
  method: string | null;
  noticePeriodDays: number | null;
  /** Optional exact notice window in hours when stated (e.g., 24 for "24 hours before billing"). */
  noticePeriodHours?: number | null;
  noticeSummary: string | null;
  deadlineOrTrigger: string | null;
  stopsRenewalImmediately: boolean | null;
  accessContinuesAfterCancellation: boolean | null;
  currentPeriodRefundable: boolean | null;
  refundConditionSummary: string | null;
  prerequisites: string[];
  missingDetails: string[];
  avoidableNextChargeMinor: number | null;
  avoidableCostCurrency: string | null;
  avoidableCostBasis: string | null;
  checklist: CancellationChecklistItem[];
  evidence: Evidence[];
}

export interface VerificationSummary {
  totalQuotesChecked: number;
  verifiedQuotes: number;
  correctedPageNumbers: number;
  excludedQuotes: number;
  excludedFindings: number;
}

export interface AnalysisMeta {
  sourceType: SourceType;
  fileName: string | null;
  pageCount: number | null;
  characterCount: number;
  analyzedAt: string;
  disclaimer: string;
}

export interface SubscriptionAnalysis {
  providerName: string | null;
  planName: string | null;
  currency: string | null;

  trial: {
    durationDays: number | null;
    priceMinor: number | null;
    evidence: Evidence[];
  } | null;

  introductoryPrice: PriceTerm | null;
  recurringPrice: PriceTerm | null;
  oneTimeFees: PriceTerm[];

  autoRenewal: boolean | null;
  firstChargeSummary: string | null;
  cancellationSummary: string | null;
  refundSummary: string | null;

  findings: Finding[];

  projections: Projection[];

  missingInformation: string[];
  assumptions: string[];

  /** Optional enriched decision-intelligence fields (backwards-compatible with core UI contract). */
  analysisSource?: 'live' | 'demo';
  meta?: AnalysisMeta;
  firstChargeAfterDays?: number | null;
  minimumCommitment?: MinimumCommitment | null;
  priceChanges?: ScheduledPriceChange[];
  cancellation?: CancellationIntelligence;
  ambiguities?: string[];
  questionsToAsk?: string[];
  unverifiedFindings?: Finding[];
  verificationSummary?: VerificationSummary;
}

export interface FinePrintUIProps {
  stage: AnalyzerStage;
  analysis: SubscriptionAnalysis | null;
  error: string | null;

  onAnalyzeText: (text: string) => void;
  onAnalyzeFile: (file: File) => void;
  onLoadDemo: () => void;
  onReset: () => void;
  onExport: () => void;
}

/** Internal extracted document representation (never persisted permanently). */
export interface DocumentPage {
  pageNumber: number | null;
  text: string;
}

export interface PendingDocumentReview {
  sourceType: 'text' | 'pdf';
  fileName: string | null;
  pages: DocumentPage[];
  pageCount: number | null;
  characterCount: number;
  warnings: string[];
}
