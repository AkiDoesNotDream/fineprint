import type {
  DocumentPage,
  Finding,
  PriceTerm,
  SubscriptionAnalysis,
} from '../types/subscription.js';
import { buildCancellationIntelligence } from '../lib/cancellationEngine.js';
import { calculateProjections } from '../lib/costCalculator.js';
import {
  createEvidenceVerifier,
  verifyAndPartitionFindings,
} from '../lib/evidenceValidator.js';

/**
 * Deterministic fictional FocusFlow Premium subscription agreement used solely for Demo Mode.
 * Works completely offline without any Gemini API key.
 * All projections are calculated by the real deterministic TypeScript cost calculator.
 */
export const DEMO_DOCUMENT_PAGES: DocumentPage[] = [
  {
    pageNumber: 1,
    text: `FocusFlow Premium — Subscription Terms (Fictional Sample Document)

1. Free Trial & Introductory Offer
New subscribers receive a 7-day free trial starting on activation (Days 1 through 7). If you do not cancel before the free trial ends, your first payment is an introductory price of ₹199 for the first 30-day paid period, charged on Day 8.

2. Regular Recurring Billing & Taxes
After the initial 30-day introductory period, FocusFlow Premium renews at the regular recurring payment of ₹999 every 30 days thereafter. Your first regular renewal charge occurs on Day 38. All listed prices include applicable taxes.

3. Automatic Renewal
Your FocusFlow Premium subscription automatically renews every 30 days unless you cancel in accordance with Section 4 before your next scheduled billing event.`,
  },
  {
    pageNumber: 2,
    text: `4. Cancellation Policy
You may cancel your subscription in Account Settings > Subscription > Cancel Plan. To prevent the next scheduled billing event, you must cancel at least 24 hours before that billing event occurs. There is no separate cancellation fee.

5. Access After Cancellation
When you cancel during a paid period, cancellation stops future automatic renewals and you retain access until the end of the current paid period.

6. Refunds
There is no general refund for unused days remaining in a paid period after cancellation, except where required by applicable law.`,
  },
];

export function getDemoAgreementPlainText(): string {
  return DEMO_DOCUMENT_PAGES.map(
    (p) => `[Page ${p.pageNumber}]\n${p.text}`
  ).join('\n\n');
}

export function buildDemoAnalysis(): SubscriptionAnalysis {
  const verifier = createEvidenceVerifier(DEMO_DOCUMENT_PAGES, true);

  const trialEvidence = verifier.verifyList([
    {
      quote:
        'New subscribers receive a 7-day free trial starting on activation (Days 1 through 7).',
      pageNumber: 1,
      section: '1. Free Trial & Introductory Offer',
    },
  ]);

  const introEvidence = verifier.verifyList([
    {
      quote:
        'your first payment is an introductory price of ₹199 for the first 30-day paid period, charged on Day 8.',
      pageNumber: 1,
      section: '1. Free Trial & Introductory Offer',
    },
  ]);

  const recurringEvidence = verifier.verifyList([
    {
      quote:
        'FocusFlow Premium renews at the regular recurring payment of ₹999 every 30 days thereafter. Your first regular renewal charge occurs on Day 38.',
      pageNumber: 1,
      section: '2. Regular Recurring Billing & Taxes',
    },
  ]);

  const cancellationEvidence = verifier.verifyList([
    {
      quote:
        'You may cancel your subscription in Account Settings > Subscription > Cancel Plan. To prevent the next scheduled billing event, you must cancel at least 24 hours before that billing event occurs. There is no separate cancellation fee.',
      pageNumber: 2,
      section: '4. Cancellation Policy',
    },
    {
      quote:
        'When you cancel during a paid period, cancellation stops future automatic renewals and you retain access until the end of the current paid period.',
      pageNumber: 2,
      section: '5. Access After Cancellation',
    },
  ]);

  const refundEvidence = verifier.verifyList([
    {
      quote:
        'There is no general refund for unused days remaining in a paid period after cancellation, except where required by applicable law.',
      pageNumber: 2,
      section: '6. Refunds',
    },
  ]);

  const trial = {
    durationDays: 7,
    priceMinor: 0,
    evidence: trialEvidence,
  };

  const introductoryPrice: PriceTerm = {
    label: 'Introductory 30-day period',
    amountMinor: 19_900,
    currency: 'INR',
    interval: 'monthly',
    intervalDays: 30,
    appliesAfterDays: 7, // Day 8 (1-indexed activation Day 1 = offset 0)
    durationCycles: 1,
    durationDays: 30,
    evidence: introEvidence,
  };

  const recurringPrice: PriceTerm = {
    label: 'Regular 30-day renewal',
    amountMinor: 99_900,
    currency: 'INR',
    interval: 'monthly',
    intervalDays: 30,
    appliesAfterDays: 37, // Day 38 (1-indexed activation Day 1 = offset 0)
    evidence: recurringEvidence,
  };

  const { verifiedFindings, unverifiedFindings } = verifyAndPartitionFindings(
    [
      {
        id: 'ff-trial-to-intro',
        title: '7-day free trial converts to ₹199 introductory charge on Day 8',
        category: 'Free Trial',
        severity: 'high',
        explanation:
          'You receive a 7-day free trial (Days 1–7). Unless cancelled at least 24 hours before Day 8, you are automatically billed ₹199 for the first 30-day paid period.',
        whyItMatters:
          'The low ₹199 introductory price lasts only one 30-day period before jumping 5× to ₹999 every 30 days.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'New subscribers receive a 7-day free trial starting on activation (Days 1 through 7). If you do not cancel before the free trial ends, your first payment is an introductory price of ₹199 for the first 30-day paid period, charged on Day 8.',
            pageNumber: 1,
            section: '1. Free Trial & Introductory Offer',
          },
        ],
      },
      {
        id: 'ff-recurring-jump',
        title: 'Regular ₹999 charge begins automatically on Day 38',
        category: 'Recurring Billing',
        severity: 'high',
        explanation:
          'After the first 30-day introductory period, FocusFlow Premium automatically renews at ₹999 every 30 days (starting Day 38). All prices include applicable taxes.',
        whyItMatters:
          'Across 12 paid 30-day periods (₹199 intro + 11 × ₹999 renewals), your commitment reaches ₹11,188.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'After the initial 30-day introductory period, FocusFlow Premium renews at the regular recurring payment of ₹999 every 30 days thereafter. Your first regular renewal charge occurs on Day 38. All listed prices include applicable taxes.',
            pageNumber: 1,
            section: '2. Regular Recurring Billing & Taxes',
          },
        ],
      },
      {
        id: 'ff-auto-renewal',
        title: 'Automatic renewal every 30 days until cancelled',
        category: 'Automatic Renewal',
        severity: 'high',
        explanation:
          'The subscription continues renewing every 30 days without additional confirmation unless you actively cancel ahead of the deadline.',
        whyItMatters:
          'Remember that a 30-day cycle shifts earlier than calendar months over the course of a year.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'Your FocusFlow Premium subscription automatically renews every 30 days unless you cancel in accordance with Section 4 before your next scheduled billing event.',
            pageNumber: 1,
            section: '3. Automatic Renewal',
          },
        ],
      },
      {
        id: 'ff-cancel-notice',
        title: 'Cancel at least 24 hours before the next billing event',
        category: 'Cancellation',
        severity: 'medium',
        explanation:
          'Cancellation happens in Account Settings > Subscription > Cancel Plan with at least 24 hours’ notice before the upcoming charge. No separate cancellation fee applies, and access continues until period end.',
        whyItMatters:
          'Cancelling less than 24 hours before Day 8 or Day 38 may miss the cutoff and still trigger the upcoming charge.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'You may cancel your subscription in Account Settings > Subscription > Cancel Plan. To prevent the next scheduled billing event, you must cancel at least 24 hours before that billing event occurs. There is no separate cancellation fee.',
            pageNumber: 2,
            section: '4. Cancellation Policy',
          },
        ],
      },
      {
        id: 'ff-no-refunds',
        title: 'No general refund for unused days after cancellation',
        category: 'Refund Policy',
        severity: 'medium',
        explanation:
          'Paid periods are non-refundable for unused days after cancellation, except where law requires a refund. Access continues until the current paid period expires.',
        whyItMatters:
          'Once the ₹199 or ₹999 payment posts, you should expect to use the remaining days rather than recover a prorated refund.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'There is no general refund for unused days remaining in a paid period after cancellation, except where required by applicable law.',
            pageNumber: 2,
            section: '6. Refunds',
          },
        ],
      },
      {
        id: 'ff-tax-inclusive',
        title: 'Listed prices include applicable taxes',
        category: 'Additional Fees',
        severity: 'low',
        explanation:
          'The stated ₹199 introductory charge and ₹999 regular renewal explicitly include applicable taxes, and there is no separate cancellation fee.',
        whyItMatters:
          'Your billed card statement matches the quoted prices with no surprise checkout tax surcharge or exit penalty.',
        confidence: 'high',
        evidence: [
          {
            quote: 'All listed prices include applicable taxes.',
            pageNumber: 1,
            section: '2. Regular Recurring Billing & Taxes',
          },
        ],
      },
    ],
    verifier
  );

  // Calculated strictly by the deterministic TypeScript minor-unit engine.
  const projections = calculateProjections({
    currency: 'INR',
    trial,
    introductoryPrice,
    recurringPrice,
    oneTimeFees: [],
    priceChanges: [],
    autoRenewal: true,
    firstChargeAfterDays: 7,
    minimumCommitment: null,
  });

  const cancellation = buildCancellationIntelligence({
    autoRenewal: true,
    trial,
    recurringPrice,
    minimumCommitment: null,
    method: 'Account Settings > Subscription > Cancel Plan',
    noticePeriodDays: null,
    noticePeriodHours: 24,
    noticeSummary: 'At least 24 hours before the next scheduled billing event.',
    deadlineOrTrigger:
      'At least 24 hours before Day 8 (₹199 intro charge), then 24 hours before Day 38 and every 30 days thereafter.',
    stopsRenewalImmediately: true,
    accessContinuesAfterCancellation: true,
    prerequisites: [],
    cancellationEvidence,
    currentPeriodRefundable: false,
    refundConditionSummary:
      'No general refund for unused days in a paid period after cancellation, except where required by applicable law. No separate cancellation fee.',
    refundEvidence,
  });

  const findings: Finding[] = verifiedFindings;
  const charCount = DEMO_DOCUMENT_PAGES.reduce((acc, p) => acc + p.text.length, 0);

  return {
    providerName: 'FocusFlow (Sample Demo)',
    planName: 'Premium',
    currency: 'INR',
    trial,
    introductoryPrice,
    recurringPrice,
    oneTimeFees: [],
    autoRenewal: true,
    firstChargeSummary:
      '₹199.00 introductory payment on Day 8 (for first 30-day paid period), then ₹999.00 on Day 38 and every 30 days thereafter. Tax-inclusive.',
    cancellationSummary:
      'Cancel via Account Settings > Subscription > Cancel Plan at least 24 hours before the next billing event. No cancellation fee; access continues through the current paid period.',
    refundSummary:
      'No general refund for unused days remaining in a paid period, except where required by applicable law.',
    findings,
    projections,
    missingInformation: [
      'Exact timezone and billing hour used to evaluate the 24-hour cancellation notice cutoff.',
      'Whether FocusFlow must give advance email notice before raising the ₹999 recurring price in the future.',
      'Fallback support channel if the in-app Cancel Plan page is unavailable.',
    ],
    assumptions: [
      'SAMPLE ANALYSIS — Generated deterministically from the fictional FocusFlow Premium agreement without calling the Gemini API.',
      'Projections are computed by FinePrint’s TypeScript minor-unit engine using 30-day billing periods from activation (Day 8 intro, Day 38 first regular renewal).',
      'Prices include applicable taxes as explicitly stated in Section 2; no cancellation fee applies.',
    ],
    analysisSource: 'demo',
    meta: {
      sourceType: 'demo',
      fileName: 'focusflow-premium-sample-terms.pdf (fictional demo)',
      pageCount: 2,
      characterCount: charCount,
      analyzedAt: 'Sample demo (offline deterministic fixture)',
      disclaimer:
        'Sample Analysis: This fictional FocusFlow Premium agreement demonstrates FinePrint without an API key. It did not come from a live upload and is not legal advice.',
    },
    firstChargeAfterDays: 7,
    minimumCommitment: null,
    priceChanges: [],
    cancellation,
    ambiguities: [
      'The terms specify "at least 24 hours before that billing event" without stating the exact hour of day or timezone when billing runs.',
    ],
    questionsToAsk: [
      'At what exact time and timezone does my Day 8 and Day 38 billing event execute?',
      'How many days of advance email notice are provided before any future price increase?',
      'What email or ticket reference guarantees my cancellation is honoured if Account Settings is down?',
      'Does deleting my FocusFlow account automatically cancel the active subscription?',
    ],
    unverifiedFindings,
    verificationSummary: verifier.getSummary(),
  };
}
