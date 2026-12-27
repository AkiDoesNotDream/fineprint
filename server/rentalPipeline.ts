import type { RentalAnalysis } from '../src/types/rental.js';
import type { DocumentPage } from '../src/types/subscription.js';
import {
  createEvidenceVerifier,
  verifyAndPartitionFindings,
} from '../src/lib/evidenceValidator.js';
import { computeRentalCostProjection } from '../src/lib/rentalCalculator.js';
import type { RentalExtraction } from '../src/lib/rentalSchemas.js';

function normalizeCurrency(code: string | null | undefined): string | null {
  if (!code) return null;
  const cleaned = code.trim().toUpperCase();
  return cleaned.length >= 3 ? cleaned : null;
}

export function assembleRentalAnalysis(
  extraction: RentalExtraction,
  pages: DocumentPage[],
  meta: { sourceType: 'text' | 'pdf'; fileName: string | null }
): RentalAnalysis {
  const isPaginatedPdf = meta.sourceType === 'pdf';
  const verifier = createEvidenceVerifier(pages, isPaginatedPdf);

  const primaryCurrency = normalizeCurrency(extraction.currency);

  const financials = {
    ...extraction.financials,
    currency: primaryCurrency,
    evidence: verifier.verifyList(extraction.financials.evidence),
  };

  const tenancy = {
    ...extraction.tenancy,
    evidence: verifier.verifyList(extraction.tenancy.evidence),
  };

  const deposit = {
    ...extraction.deposit,
    depositAmountMinor:
      extraction.deposit.depositAmountMinor ?? financials.securityDepositMinor,
    evidence: verifier.verifyList(extraction.deposit.evidence),
  };

  const { verifiedFindings, unverifiedFindings } = verifyAndPartitionFindings(
    extraction.findings,
    verifier
  );

  const computedCosts = computeRentalCostProjection({
    currency: primaryCurrency,
    financials,
    tenancy,
  });

  const missingInformation = [...extraction.missingInformation];
  const assumptions = [...extraction.assumptions];

  if (financials.monthlyRentMinor === null) {
    missingInformation.push('Monthly rent amount is not specified.');
  }
  if (deposit.depositAmountMinor === null) {
    missingInformation.push('Security deposit amount is not specified.');
  }
  if (tenancy.lockInMonths === null && !tenancy.lockInSummary) {
    missingInformation.push('Lock-in duration is not specified.');
  }
  if (
    tenancy.noticePeriodMonths === null &&
    tenancy.noticePeriodDays === null &&
    !tenancy.noticeSummary
  ) {
    missingInformation.push('Move-out notice period is not specified.');
  }
  if (deposit.refundDeadlineDays === null && !deposit.refundDeadlineSummary) {
    missingInformation.push('Security deposit refund deadline is not specified.');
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
    documentType: 'rental',
    propertyLabel: extraction.propertyLabel,
    landlordName: extraction.landlordName,
    tenantName: extraction.tenantName,
    currency: primaryCurrency,
    financials,
    tenancy,
    deposit,
    computedCosts,
    findings: verifiedFindings,
    missingInformation: dedupe(missingInformation),
    assumptions: dedupe(assumptions),
    ambiguities: dedupe(extraction.ambiguities),
    questionsToAsk: dedupe(extraction.questionsToAsk),
    itemsRequiringProfessionalReview: dedupe([
      ...extraction.itemsRequiringProfessionalReview,
      'Confirm stamp duty, registration rules, and local tenancy law protections with a qualified property lawyer.',
    ]),
    analysisSource: 'live',
    meta: {
      sourceType: meta.sourceType,
      fileName: meta.fileName,
      pageCount: isPaginatedPdf ? pages.length : null,
      characterCount: charCount,
      analyzedAt: new Date().toISOString(),
      disclaimer:
        'Rental agreement intelligence generated using Google Gemini with server-side verbatim quotation verification and deterministic minor-unit arithmetic. Not legal advice.',
    },
    unverifiedFindings,
    verificationSummary,
  };
}
