import type {
  DocumentPage,
  Evidence,
  Finding,
  VerificationSummary,
} from '../types/subscription.js';
import type { RawEvidence } from './schemas.js';

interface NormalizedPage {
  pageNumber: number | null;
  raw: string;
  normalized: string;
  dehyphenated: string;
}

/**
 * Normalizes punctuation, quotes, dashes, zero-width characters, and whitespace
 * for reliable substring matching without altering factual meaning.
 */
export function normalizeForMatching(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[\u2018\u2019\u201A\u201B`]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function dehyphenateForMatching(input: string): string {
  return normalizeForMatching(input.replace(/([A-Za-z])-\s*\n\s*([A-Za-z])/g, '$1$2'));
}

function preparePages(pages: DocumentPage[]): NormalizedPage[] {
  return pages.map((page) => ({
    pageNumber: page.pageNumber,
    raw: page.text,
    normalized: normalizeForMatching(page.text),
    dehyphenated: dehyphenateForMatching(page.text),
  }));
}

function pageMatchesQuote(page: NormalizedPage, rawQuote: string): boolean {
  const normQuote = normalizeForMatching(rawQuote);
  // Require a meaningful substring rather than empty or single-character hits.
  if (normQuote.length < 4) return false;
  if (page.raw.includes(rawQuote)) return true;
  if (page.normalized.includes(normQuote)) return true;
  const dehyphQuote = dehyphenateForMatching(rawQuote);
  if (dehyphQuote.length >= 4 && page.dehyphenated.includes(dehyphQuote)) return true;
  return false;
}

export interface EvidenceVerificationTracker {
  verifyList: (rawList: RawEvidence[]) => Evidence[];
  recordExcludedFinding: () => void;
  getSummary: () => VerificationSummary;
}

export function createEvidenceVerifier(
  pages: DocumentPage[],
  isPaginatedPdf: boolean
): EvidenceVerificationTracker {
  const prepared = preparePages(pages);

  const summary: VerificationSummary = {
    totalQuotesChecked: 0,
    verifiedQuotes: 0,
    correctedPageNumbers: 0,
    excludedQuotes: 0,
    excludedFindings: 0,
  };

  function verifySingle(raw: RawEvidence): Evidence | null {
    summary.totalQuotesChecked += 1;
    const cleanedQuote = raw.quote.trim();
    if (!cleanedQuote) {
      summary.excludedQuotes += 1;
      return null;
    }

    const claimedPage = isPaginatedPdf ? raw.pageNumber : null;

    // 1. Check the claimed page first when paginated.
    if (claimedPage !== null) {
      const target = prepared.find((p) => p.pageNumber === claimedPage);
      if (target && pageMatchesQuote(target, cleanedQuote)) {
        summary.verifiedQuotes += 1;
        return {
          quote: cleanedQuote,
          pageNumber: target.pageNumber ?? undefined,
          section: raw.section ?? undefined,
          verified: true,
        };
      }
    }

    // 2. Search across all pages to find the true page number (never invent one).
    const matchedPage = prepared.find((p) => pageMatchesQuote(p, cleanedQuote));
    if (matchedPage) {
      summary.verifiedQuotes += 1;
      const hasRealPage = isPaginatedPdf && matchedPage.pageNumber !== null;
      const corrected =
        hasRealPage &&
        claimedPage !== null &&
        matchedPage.pageNumber !== claimedPage;
      if (corrected) {
        summary.correctedPageNumbers += 1;
      }

      return {
        quote: cleanedQuote,
        pageNumber: hasRealPage ? (matchedPage.pageNumber as number) : undefined,
        section: raw.section ?? undefined,
        verified: true,
        verificationNote: corrected
          ? `Page reference corrected from page ${claimedPage} to page ${matchedPage.pageNumber}.`
          : undefined,
      };
    }

    // 3. Could not verify quote in source text.
    summary.excludedQuotes += 1;
    return null;
  }

  return {
    verifyList(rawList: RawEvidence[]): Evidence[] {
      const verified: Evidence[] = [];
      const seen = new Set<string>();
      for (const raw of rawList) {
        const result = verifySingle(raw);
        if (result) {
          const dedupeKey = `${result.pageNumber ?? 'n'}::${normalizeForMatching(result.quote)}`;
          if (!seen.has(dedupeKey)) {
            seen.add(dedupeKey);
            verified.push(result);
          }
        }
      }
      return verified;
    },
    recordExcludedFinding() {
      summary.excludedFindings += 1;
    },
    getSummary() {
      return { ...summary };
    },
  };
}

export interface PartitionedFindings {
  verifiedFindings: Finding[];
  unverifiedFindings: Finding[];
}

export function verifyAndPartitionFindings(
  rawFindings: Array<{
    id: string;
    title: string;
    category: string;
    severity: Finding['severity'];
    explanation: string;
    whyItMatters: string;
    confidence: Finding['confidence'];
    evidence: RawEvidence[];
  }>,
  verifier: EvidenceVerificationTracker
): PartitionedFindings {
  const verifiedFindings: Finding[] = [];
  const unverifiedFindings: Finding[] = [];

  rawFindings.forEach((raw, index) => {
    const safeId = raw.id.trim() || `finding-${index + 1}`;
    const verifiedEvidence = verifier.verifyList(raw.evidence);

    if (verifiedEvidence.length > 0) {
      // Downgrade confidence if some supporting quotes had to be dropped.
      const droppedSome = verifiedEvidence.length < raw.evidence.length;
      const confidence: Finding['confidence'] =
        droppedSome && raw.confidence === 'high' ? 'medium' : raw.confidence;

      verifiedFindings.push({
        id: safeId,
        title: raw.title.trim(),
        category: raw.category,
        severity: raw.severity,
        explanation: raw.explanation.trim(),
        whyItMatters: raw.whyItMatters.trim(),
        evidence: verifiedEvidence,
        confidence,
      });
    } else {
      verifier.recordExcludedFinding();
      unverifiedFindings.push({
        id: `${safeId}-unverified`,
        title: raw.title.trim(),
        category: raw.category,
        severity: 'info',
        explanation: raw.explanation.trim(),
        whyItMatters: raw.whyItMatters.trim(),
        evidence: raw.evidence.map((ev) => ({
          quote: ev.quote.trim(),
          section: ev.section ?? undefined,
          verified: false,
          verificationNote:
            'Excluded from verified findings: exact quotation could not be matched in the provided document text.',
        })),
        confidence: 'low',
      });
    }
  });

  return { verifiedFindings, unverifiedFindings };
}
