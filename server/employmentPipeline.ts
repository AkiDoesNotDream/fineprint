import type {
  CompensationBreakdown,
  EmploymentAnalysis,
} from '../src/types/employment.js';
import type { DocumentPage } from '../src/types/subscription.js';
import { computeCompensationSummary } from '../src/lib/employmentCalculator.js';
import type { EmploymentExtraction } from '../src/lib/employmentSchemas.js';
import {
  createEvidenceVerifier,
  verifyAndPartitionFindings,
} from '../src/lib/evidenceValidator.js';
import { NOT_SPECIFIED_TEXT } from '../src/lib/cancellationEngine.js';

function normalizeCurrency(code: string | null | undefined): string | null {
  if (!code) return null;
  const cleaned = code.trim().toUpperCase();
  return cleaned.length >= 3 ? cleaned : null;
}

export function assembleEmploymentAnalysis(
  extraction: EmploymentExtraction,
  pages: DocumentPage[],
  meta: { sourceType: 'text' | 'pdf'; fileName: string | null }
): EmploymentAnalysis {
  const isPaginatedPdf = meta.sourceType === 'pdf';
  const verifier = createEvidenceVerifier(pages, isPaginatedPdf);

  const primaryCurrency =
    normalizeCurrency(extraction.currency) ??
    normalizeCurrency(extraction.compensation.lineItems[0]?.currency) ??
    null;

  const compensation: CompensationBreakdown = {
    currency: primaryCurrency,
    headlineCtcAnnualMinor: extraction.compensation.headlineCtcAnnualMinor,
    fixedAnnualMinor: extraction.compensation.fixedAnnualMinor,
    variableAnnualMinor: extraction.compensation.variableAnnualMinor,
    performanceBonusAnnualMinor: extraction.compensation.performanceBonusAnnualMinor,
    joiningBonusMinor: extraction.compensation.joiningBonusMinor,
    retentionBonusMinor: extraction.compensation.retentionBonusMinor,
    employerPfAnnualMinor: extraction.compensation.employerPfAnnualMinor,
    gratuityAnnualMinor: extraction.compensation.gratuityAnnualMinor,
    insuranceAndBenefitsAnnualMinor: extraction.compensation.insuranceAndBenefitsAnnualMinor,
    monthlyGrossStatedMinor: extraction.compensation.monthlyGrossStatedMinor,
    statedDeductionsMonthlyMinor: extraction.compensation.statedDeductionsMonthlyMinor,
    lineItems: extraction.compensation.lineItems.map((item) => ({
      label: item.label.trim(),
      amountMinor: Math.round(item.amountMinor),
      currency: item.currency.trim().toUpperCase(),
      frequency: item.frequency,
      kind: item.kind,
      conditions: item.conditions,
      evidence: verifier.verifyList(item.evidence),
    })),
    evidence: verifier.verifyList(extraction.compensation.evidence),
  };

  const obligations = {
    ...extraction.obligations,
    serviceBondPenaltyCurrency: normalizeCurrency(
      extraction.obligations.serviceBondPenaltyCurrency
    ),
    evidence: verifier.verifyList(extraction.obligations.evidence),
  };

  const { verifiedFindings, unverifiedFindings } = verifyAndPartitionFindings(
    extraction.findings,
    verifier
  );

  const computedCompensation = computeCompensationSummary(compensation);
  const missingInformation = [...extraction.missingInformation];
  const assumptions = [...extraction.assumptions];

  if (compensation.fixedAnnualMinor === null) {
    missingInformation.push(
      'Fixed annual cash compensation breakup is not specified (headline CTC is NOT treated as guaranteed cash).'
    );
  }
  if (obligations.noticePeriodDays === null && !obligations.noticeSummary) {
    missingInformation.push('Notice period requirement is not specified.');
  }
  if (obligations.probationPeriodDays === null && !obligations.probationSummary) {
    missingInformation.push('Probation period details are not specified.');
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
    documentType: 'employment',
    companyName: extraction.companyName,
    roleTitle: extraction.roleTitle,
    currency: primaryCurrency,
    joiningDateText: extraction.joiningDateText || NOT_SPECIFIED_TEXT,
    compensation,
    computedCompensation,
    obligations,
    findings: verifiedFindings,
    missingInformation: dedupe(missingInformation),
    assumptions: dedupe(assumptions),
    ambiguities: dedupe(extraction.ambiguities),
    questionsToAsk: dedupe(extraction.questionsToAsk),
    itemsRequiringProfessionalReview: dedupe([
      ...extraction.itemsRequiringProfessionalReview,
      'Verify final payroll deductions, tax-regime impact, and legal enforceability of restrictive/repayment clauses with qualified professionals.',
    ]),
    analysisSource: 'live',
    meta: {
      sourceType: meta.sourceType,
      fileName: meta.fileName,
      pageCount: isPaginatedPdf ? pages.length : null,
      characterCount: charCount,
      analyzedAt: new Date().toISOString(),
      disclaimer:
        'Employment offer intelligence generated using Google Gemini with server-side verbatim quotation verification and deterministic minor-unit arithmetic. Not legal or tax advice.',
    },
    unverifiedFindings,
    verificationSummary,
  };
}
