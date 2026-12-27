import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { z } from 'zod';
import { assembleSubscriptionAnalysis } from '../server/analysisPipeline.js';
import {
  buildDemoAnalysis,
  getDemoAgreementPlainText,
} from '../src/data/demoAnalysis.js';
import { calculateProjections } from '../src/lib/costCalculator.js';
import {
  createEvidenceVerifier,
  verifyAndPartitionFindings,
} from '../src/lib/evidenceValidator.js';
import { formatMinorCurrency } from '../src/lib/formatters.js';
import {
  generateMarkdownReport,
  generatePrintableHtmlReport,
} from '../src/lib/reportExporter.js';
import {
  AnalyzeRequestSchema,
  GeminiExtractionSchema,
  SubscriptionAnalysisSchema,
  type GeminiExtraction,
} from '../src/lib/schemas.js';
import { buildCancellationIntelligence } from '../src/lib/cancellationEngine.js';

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err instanceof Error ? err.message : String(err)}`);
  }
}

console.log('Running FinePrint test suite...\n');

// 1. Zod v4 JSON Schema generation compatibility for @google/genai
await test('Zod v4 native z.toJSONSchema compiles GeminiExtractionSchema', () => {
  const jsonSchema = z.toJSONSchema(GeminiExtractionSchema) as Record<string, unknown>;
  assert.equal(jsonSchema.type, 'object');
  assert.ok(jsonSchema.properties && typeof jsonSchema.properties === 'object');
  const props = jsonSchema.properties as Record<string, unknown>;
  assert.ok('providerName' in props);
  assert.ok('recurringPrice' in props);
  assert.ok('findings' in props);
});

// 2. Currency formatting (integer minor units, INR Indian grouping, JPY zero-decimal)
await test('formatMinorCurrency formats INR, USD, and JPY minor units accurately', () => {
  assert.equal(formatMinorCurrency(99_900, 'INR'), '₹999.00');
  assert.equal(formatMinorCurrency(99_900, 'INR', { trimZeroFraction: true }), '₹999');
  assert.equal(formatMinorCurrency(1_198_800, 'INR', { trimZeroFraction: true }), '₹11,988');
  assert.equal(formatMinorCurrency(12_345_600, 'INR', { trimZeroFraction: true }), '₹1,23,456');
  assert.equal(formatMinorCurrency(999, 'USD'), '$9.99');
  assert.equal(formatMinorCurrency(1200, 'JPY'), '¥1,200');
  assert.equal(formatMinorCurrency(null, 'INR'), 'Not specified');
});

// 3. Cost Calculator — 7-day free trial + ₹999/month auto-renewing
await test('Cost calculator: 7-day free trial + ₹999/month gives exact 1/3/6/12-month totals', () => {
  const projections = calculateProjections({
    currency: 'INR',
    trial: { durationDays: 7, priceMinor: 0 },
    introductoryPrice: null,
    recurringPrice: {
      label: 'Pro Monthly',
      amountMinor: 99_900,
      currency: 'INR',
      interval: 'monthly',
      appliesAfterDays: 7,
      evidence: [],
    },
    oneTimeFees: [],
    priceChanges: [],
    autoRenewal: true,
    firstChargeAfterDays: 7,
    minimumCommitment: null,
  });

  assert.equal(projections.length, 4);
  assert.equal(projections[0].totalMinor, 99_900); // 1 month: Day 7
  assert.equal(projections[1].totalMinor, 299_700); // 3 months: Day 7, 37, 68
  assert.equal(projections[2].totalMinor, 599_400); // 6 months: 6 charges
  assert.equal(projections[3].totalMinor, 1_198_800); // 12 months: 12 charges
  assert.ok(projections.every((p) => Number.isSafeInteger(p.totalMinor)));
});

// 4. Cost Calculator — no trial, monthly billing
await test('Cost calculator: no trial monthly gives exactly 1, 3, 6, 12 charges', () => {
  const projections = calculateProjections({
    currency: 'USD',
    trial: null,
    introductoryPrice: null,
    recurringPrice: {
      label: 'Standard',
      amountMinor: 1000,
      currency: 'USD',
      interval: 'monthly',
      evidence: [],
    },
    oneTimeFees: [],
    priceChanges: [],
    autoRenewal: true,
    firstChargeAfterDays: 0,
    minimumCommitment: null,
  });

  assert.deepEqual(
    projections.map((p) => p.totalMinor),
    [1000, 3000, 6000, 12000]
  );
});

// 5. Cost Calculator — intro pricing + one-time fee + scheduled price increase + intervals
await test('Cost calculator: intro pricing, one-time fee, and scheduled price change', () => {
  const projections = calculateProjections({
    currency: 'USD',
    trial: null,
    introductoryPrice: {
      label: 'First 2 months promo',
      amountMinor: 500,
      currency: 'USD',
      interval: 'monthly',
      appliesAfterDays: 0,
      durationCycles: 2,
      evidence: [],
    },
    recurringPrice: {
      label: 'Regular monthly',
      amountMinor: 1500,
      currency: 'USD',
      interval: 'monthly',
      evidence: [],
    },
    oneTimeFees: [
      {
        label: 'Onboarding fee',
        amountMinor: 2500,
        currency: 'USD',
        interval: 'one_time',
        appliesAfterDays: 0,
        evidence: [],
      },
    ],
    priceChanges: [
      {
        label: 'Year-half increase',
        newAmountMinor: 2000,
        currency: 'USD',
        interval: 'monthly',
        effectiveAfterDays: 180,
        effectiveDateText: null,
        noticeDays: 30,
        evidence: [],
      },
    ],
    autoRenewal: true,
    firstChargeAfterDays: 0,
    minimumCommitment: null,
  });

  // 1 mo: onboarding (2500) + 1 intro (500) = 3000
  assert.equal(projections[0].totalMinor, 3000);
  // 3 mo: onboarding (2500) + 2 intro (1000) + 1 regular (1500) = 5000
  assert.equal(projections[1].totalMinor, 5000);
  // 6 mo: onboarding (2500) + 2 intro (1000) + 4 regular (6000) = 9500
  assert.equal(projections[2].totalMinor, 9500);
  // 12 mo: onboarding (2500) + 2 intro (1000) + 4 regular (6000) + 6 increased @ 2000 (12000) = 21500
  assert.equal(projections[3].totalMinor, 21500);
});

// 6. Cost Calculator — weekly, quarterly, yearly, non-renewing, missing price & mixed currency guards
await test('Cost calculator: weekly, quarterly, yearly, autoRenewal=false, and missing/mixed guards', () => {
  const weekly = calculateProjections({
    currency: 'INR',
    trial: null,
    introductoryPrice: null,
    recurringPrice: {
      label: 'Weekly',
      amountMinor: 10000,
      currency: 'INR',
      interval: 'weekly',
      evidence: [],
    },
    oneTimeFees: [],
    priceChanges: [],
    autoRenewal: true,
    firstChargeAfterDays: 0,
    minimumCommitment: null,
  });
  // Day 0, 7, 14, 21, 28 => 5 charges < 30
  assert.equal(weekly[0].totalMinor, 50000);

  const quarterly = calculateProjections({
    currency: 'INR',
    trial: null,
    introductoryPrice: null,
    recurringPrice: {
      label: 'Quarterly',
      amountMinor: 300000,
      currency: 'INR',
      interval: 'quarterly',
      evidence: [],
    },
    oneTimeFees: [],
    priceChanges: [],
    autoRenewal: true,
    firstChargeAfterDays: 0,
    minimumCommitment: null,
  });
  assert.equal(quarterly[3].totalMinor, 1_200_000); // 4 quarters

  const nonRenewing = calculateProjections({
    currency: 'USD',
    trial: null,
    introductoryPrice: null,
    recurringPrice: {
      label: 'Annual Pass',
      amountMinor: 9900,
      currency: 'USD',
      interval: 'yearly',
      evidence: [],
    },
    oneTimeFees: [],
    priceChanges: [],
    autoRenewal: false,
    firstChargeAfterDays: 0,
    minimumCommitment: null,
  });
  assert.deepEqual(
    nonRenewing.map((p) => p.totalMinor),
    [9900, 9900, 9900, 9900]
  );

  const missingPrice = calculateProjections({
    currency: 'INR',
    trial: null,
    introductoryPrice: null,
    recurringPrice: null,
    oneTimeFees: [],
    priceChanges: [],
    autoRenewal: null,
    firstChargeAfterDays: null,
    minimumCommitment: null,
  });
  assert.ok(missingPrice.every((p) => p.totalMinor === null));

  const mixedCurrency = calculateProjections({
    currency: 'INR',
    trial: null,
    introductoryPrice: null,
    recurringPrice: {
      label: 'Monthly',
      amountMinor: 99900,
      currency: 'INR',
      interval: 'monthly',
      evidence: [],
    },
    oneTimeFees: [
      {
        label: 'Setup',
        amountMinor: 1000,
        currency: 'USD',
        interval: 'one_time',
        evidence: [],
      },
    ],
    priceChanges: [],
    autoRenewal: true,
    firstChargeAfterDays: 0,
    minimumCommitment: null,
  });
  assert.ok(mixedCurrency.every((p) => p.totalMinor === null));
});

// 7. Evidence Validator — page correction, hyphenation, pasted-text strips page, hallucination quarantined
await test('Evidence validator verifies exact quotes, corrects pages, and quarantines hallucinations', () => {
  const verifier = createEvidenceVerifier(
    [
      {
        pageNumber: 1,
        text: 'FocusFlow Premium — 7-day free trial, then ₹199 intro and ₹999 every 30 days.',
      },
      {
        pageNumber: 2,
        text: 'Subscription fees already billed are generally non-refundable, except where required by law.',
      },
    ],
    true
  );
  const { verifiedFindings, unverifiedFindings } = verifyAndPartitionFindings(
    [
      {
        id: 'wrong-page',
        title: 'Refund restriction',
        category: 'Refund Policy',
        severity: 'high',
        explanation: 'No refunds.',
        whyItMatters: 'You lose the fee.',
        confidence: 'high',
        evidence: [
          {
            quote:
              'Subscription fees already billed are generally non-refundable',
            pageNumber: 1, // Deliberately wrong — actually on Page 2
            section: '4. Refunds',
          },
        ],
      },
      {
        id: 'hallucinated',
        title: 'Fake cancellation fee',
        category: 'Additional Fees',
        severity: 'high',
        explanation: 'Claims a fee that does not exist.',
        whyItMatters: 'Must NOT appear as verified.',
        confidence: 'high',
        evidence: [
          {
            quote: 'A hidden cancellation penalty of ₹50,000 applies immediately.',
            pageNumber: 2,
            section: null,
          },
        ],
      },
    ],
    verifier
  );

  assert.equal(verifiedFindings.length, 1);
  assert.equal(verifiedFindings[0].evidence[0].pageNumber, 2);
  assert.equal(verifiedFindings[0].evidence[0].verified, true);
  assert.equal(unverifiedFindings.length, 1);
  assert.equal(unverifiedFindings[0].evidence[0].verified, false);
  assert.equal(verifier.getSummary().correctedPageNumbers, 1);
  assert.equal(verifier.getSummary().excludedFindings, 1);

  // Pasted text must NEVER retain invented page numbers.
  const textVerifier = createEvidenceVerifier(
    [{ pageNumber: null, text: 'Cancel at least 3 days before renewal.' }],
    false
  );
  const verifiedTextEv = textVerifier.verifyList([
    {
      quote: 'Cancel at least 3 days before renewal.',
      pageNumber: 4, // Invented!
      section: null,
    },
  ]);
  assert.equal(verifiedTextEv.length, 1);
  assert.equal(verifiedTextEv[0].pageNumber, undefined);
});

// 8. Cancellation Intelligence — avoidable cost guard with early exit fee
await test('Cancellation intelligence computes avoidable charge only when safe', () => {
  const safe = buildCancellationIntelligence({
    autoRenewal: true,
    trial: { durationDays: 7, priceMinor: 0 },
    recurringPrice: {
      label: 'Pro',
      amountMinor: 99900,
      currency: 'INR',
      interval: 'monthly',
      evidence: [],
    },
    minimumCommitment: null,
    method: 'Account settings',
    noticePeriodDays: 2,
    noticeSummary: null,
    deadlineOrTrigger: '2 days before renewal',
    stopsRenewalImmediately: true,
    accessContinuesAfterCancellation: true,
    prerequisites: [],
    cancellationEvidence: [],
    currentPeriodRefundable: false,
    refundConditionSummary: null,
    refundEvidence: [],
  });
  assert.equal(safe.avoidableNextChargeMinor, 99900);
  assert.ok(safe.checklist.length >= 5);

  const locked = buildCancellationIntelligence({
    autoRenewal: true,
    trial: null,
    recurringPrice: {
      label: 'Annual',
      amountMinor: 99900,
      currency: 'INR',
      interval: 'monthly',
      evidence: [],
    },
    minimumCommitment: {
      durationDays: 365,
      durationLabel: '12 months',
      earlyExitFeeMinor: 500000,
      earlyExitCurrency: 'INR',
      earlyExitSummary: '₹5,000 early exit fee.',
      evidence: [],
    },
    method: 'Email',
    noticePeriodDays: 30,
    noticeSummary: null,
    deadlineOrTrigger: null,
    stopsRenewalImmediately: null,
    accessContinuesAfterCancellation: null,
    prerequisites: [],
    cancellationEvidence: [],
    currentPeriodRefundable: null,
    refundConditionSummary: null,
    refundEvidence: [],
  });
  assert.equal(locked.avoidableNextChargeMinor, null);
});

// 9. Demo Mode — FocusFlow Premium works without API key, schema-valid, all quotes verified, exact 30-day projections
await test('Demo mode builds FocusFlow Premium analysis with exact ₹199/₹2,197/₹5,194/₹11,188 projections', () => {
  const demo = buildDemoAnalysis();
  const parsed = SubscriptionAnalysisSchema.safeParse(demo);
  assert.ok(parsed.success, parsed.success ? '' : JSON.stringify(parsed.error.issues));
  assert.equal(demo.analysisSource, 'demo');
  assert.equal(demo.providerName, 'FocusFlow (Sample Demo)');
  assert.equal(demo.planName, 'Premium');
  assert.equal(demo.trial?.durationDays, 7);
  assert.equal(demo.introductoryPrice?.amountMinor, 19_900);
  assert.equal(demo.introductoryPrice?.intervalDays, 30);
  assert.equal(demo.introductoryPrice?.appliesAfterDays, 7); // Day 8
  assert.equal(demo.recurringPrice?.amountMinor, 99_900);
  assert.equal(demo.recurringPrice?.intervalDays, 30);
  assert.equal(demo.recurringPrice?.appliesAfterDays, 37); // Day 38
  assert.equal(demo.currency, 'INR');
  assert.equal(demo.autoRenewal, true);
  assert.equal(demo.cancellation?.noticePeriodHours, 24);
  assert.equal(demo.cancellation?.accessContinuesAfterCancellation, true);
  assert.equal(demo.cancellation?.currentPeriodRefundable, false);
  assert.equal(demo.verificationSummary?.excludedQuotes, 0);
  assert.equal(demo.verificationSummary?.excludedFindings, 0);
  assert.deepEqual(
    demo.projections.map((p) => p.totalMinor),
    [19_900, 219_700, 519_400, 1_118_800]
  );
  assert.ok(getDemoAgreementPlainText().includes('₹199'));
  assert.ok(getDemoAgreementPlainText().includes('₹999'));
});

// 10. Pipeline Assembly for pasted terms & missing-information wording
await test('assembleSubscriptionAnalysis flags missing terms accurately', () => {
  const sampleExtraction: GeminiExtraction = {
    providerName: 'TestCloud',
    planName: 'Starter',
    currency: 'INR',
    trial: null,
    introductoryPrice: null,
    recurringPrice: {
      label: 'Starter Monthly',
      amountMinor: 49900,
      currency: 'INR',
      interval: 'monthly',
      appliesAfterDays: 0,
      durationCycles: null,
      durationDays: null,
      evidence: [
        {
          quote: 'TestCloud Starter costs ₹499 per month.',
          pageNumber: 3,
          section: null,
        },
      ],
    },
    oneTimeFees: [],
    priceChanges: [],
    autoRenewal: null,
    firstChargeAfterDays: 0,
    firstChargeSummary: null,
    minimumCommitment: null,
    cancellation: {
      summary: null,
      method: null,
      noticePeriodDays: null,
      noticeSummary: null,
      deadlineOrTrigger: null,
      stopsRenewalImmediately: null,
      accessContinuesAfterCancellation: null,
      prerequisites: [],
      evidence: [],
    },
    refund: {
      summary: null,
      currentPeriodRefundable: null,
      conditionSummary: null,
      evidence: [],
    },
    findings: [
      {
        id: 'f1',
        title: 'Monthly recurring rate',
        category: 'Recurring Billing',
        severity: 'medium',
        explanation: 'Billed ₹499/month.',
        whyItMatters: '₹5,988 over 12 months.',
        confidence: 'high',
        evidence: [
          {
            quote: 'TestCloud Starter costs ₹499 per month.',
            pageNumber: 3,
            section: null,
          },
        ],
      },
    ],
    ambiguities: [],
    missingInformation: [],
    questionsToAsk: [],
    assumptions: [],
  };

  const assembled = assembleSubscriptionAnalysis(
    sampleExtraction,
    [{ pageNumber: null, text: 'TestCloud Starter costs ₹499 per month.' }],
    { sourceType: 'text', fileName: null }
  );

  assert.equal(assembled.analysisSource, 'live');
  assert.equal(assembled.cancellationSummary, 'Not specified in the provided terms.');
  assert.equal(assembled.refundSummary, 'Not specified in the provided terms.');
  assert.equal(assembled.findings[0].evidence[0].pageNumber, undefined);
  assert.ok(assembled.missingInformation.length >= 2);
});

// 11. Report Exporter — XSS escaping, Demo banner, strict 2-colour palette check
await test('Report exporters escape HTML, label Demo Mode, and obey 2-colour palette', () => {
  const demo = buildDemoAnalysis();
  demo.providerName = '<script>alert("xss")</script> SafeCo';
  const html = generatePrintableHtmlReport(demo);
  assert.ok(!html.includes('<script>alert'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('SAMPLE ANALYSIS (DEMO MODE)'));
  assert.ok(html.includes('#F4EAD2'));
  assert.ok(html.includes('#3C1B07'));

  // Verify no stray hex colors appear in generated report CSS.
  const hexes = Array.from(new Set(html.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [])).map((h) =>
    h.toUpperCase()
  );
  // Filter out HTML numeric entities like &#39;
  const realHexes = hexes.filter((h) => h !== '#39');
  assert.deepEqual(realHexes.sort(), ['#3C1B07', '#F4EAD2']);

  const md = generateMarkdownReport(demo);
  assert.ok(md.includes('SAMPLE ANALYSIS (DEMO MODE)'));
  assert.ok(md.includes('## Cancellation Checklist'));
});

// 12. Verify approved New_UI.zip fineprint-ui.css tokens remain intact
await test('New_UI.zip fineprint-ui.css contains approved design tokens verbatim', () => {
  const css = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/fineprint-ui/fineprint-ui.css'),
    'utf8'
  );
  assert.ok(css.includes('--bg:#E9EDEC'));
  assert.ok(css.includes('--lime:#DFF24F'));
  assert.ok(css.includes('--lilac:#B5A8FB'));
  assert.ok(css.includes('--mint:#72E494'));
  assert.ok(css.includes('--peach:#F6B48A'));
  assert.ok(css.includes('--ink:#121413'));
  assert.ok(css.includes('fp-sankey'));
});

// 13. Claude UI viewModel integration test (FocusFlow intro + recurring + 24h notice + null guards)
await test('Claude UI toReportView maps FocusFlow Premium accurately to ReportView', async () => {
  const { toReportView } = await import('../src/components/fineprint-ui/viewModel.js');
  const demo = buildDemoAnalysis();
  const view = toReportView(demo);

  assert.equal(view.provider, 'FocusFlow (Sample Demo)');
  assert.equal(view.plan, 'Premium');
  assert.equal(view.currency, 'INR');
  assert.ok(view.status?.includes('Sample Analysis'));
  assert.equal(view.summary?.introductoryAmount, 199);
  assert.equal(view.summary?.recurringPrice, 999);
  assert.equal(view.summary?.billingFrequency, 'Every 30 days');
  assert.ok(view.summary?.trialPeriod?.includes('7 days'));
  assert.ok(view.summary?.autoRenewal?.includes('Yes'));
  assert.ok(view.cancellation?.noticePeriod?.includes('24 hour'));
  assert.equal(view.findings?.length, demo.findings.length);
  assert.ok(view.findings?.every((f) => Boolean(f.quote)));
  assert.ok(view.findings?.some((f) => f.page === 1));
  assert.ok(view.findings?.some((f) => f.page === 2));
  assert.deepEqual(
    view.projections?.map((p) => p.total),
    [199, 2197, 5194, 11188]
  );
  assert.ok(view.projections?.[3].breakdown?.length && view.projections[3].breakdown.length >= 3);
  assert.ok(view.cancellation?.checklist && view.cancellation.checklist.length >= 5);
  assert.ok(view.questions && view.questions.length >= 1);
  assert.ok(view.unknowns && view.unknowns.length >= 1);

  // Verify null projection stays undefined (never misrepresented as 0)
  const missingView = toReportView({
    ...demo,
    analysisSource: 'live',
    recurringPrice: null,
    projections: demo.projections.map((p) => ({ ...p, totalMinor: null, billingEvents: [] })),
  });
  assert.ok(missingView.projections?.every((p) => p.total === undefined));
  assert.ok(missingView.status?.includes('Complete'));
});

// 13b. Cancellation Simulator tests (FocusFlow 24h notice + edge cases + uncertainty guards)
await test('Cancellation simulator accurately evaluates FocusFlow scenarios and missing-term uncertainty', async () => {
  const { simulateCancellation, buildCancellationPresets } = await import(
    '../src/lib/cancellationSimulator.js'
  );
  const demo = buildDemoAnalysis();
  const presets = buildCancellationPresets(demo);
  assert.ok(presets.length >= 4);
  const afterFirstPreset = presets.find((p) => p.id === 'after-first-bill');
  const afterSecondPreset = presets.find((p) => p.id === 'after-second-bill');
  assert.equal(afterFirstPreset?.hoursBeforeNextBill, null);
  assert.equal(afterSecondPreset?.hoursBeforeNextBill, null);
  const afterSecondFromPreset = simulateCancellation(demo, {
    cancelDay: afterSecondPreset!.cancelDay,
    hoursBeforeNextBill: afterSecondPreset!.hoursBeforeNextBill,
  });
  assert.equal(afterSecondFromPreset.verdict, 'avoids_next_charge');
  assert.equal(afterSecondFromPreset.paidAlreadyMinor, 119_800);
  assert.equal(afterSecondFromPreset.nextBillingDay, 68);
  assert.equal(afterSecondFromPreset.avoidableFutureMinor, 999_000);

  // Day 5 (during 7-day trial): avoids Day 8 ₹199 and entire ₹11,188 schedule
  const trialCancel = simulateCancellation(demo, { cancelDay: 5 });
  assert.equal(trialCancel.verdict, 'avoids_next_charge');
  assert.equal(trialCancel.paidAlreadyMinor, 0);
  assert.equal(trialCancel.nextBillingDay, 8);
  assert.equal(trialCancel.nextChargeMinor, 19_900);
  assert.equal(trialCancel.avoidableFutureMinor, 1_118_800);

  // Day 7 with 24h+ notice before Day 8 -> avoids ₹199
  const onTime = simulateCancellation(demo, { cancelDay: 7, hoursBeforeNextBill: 24 });
  assert.equal(onTime.verdict, 'avoids_next_charge');
  assert.equal(onTime.avoidableFutureMinor, 1_118_800);

  // Day 7 with 6h notice (<24h) -> misses Day 8 ₹199, avoids remaining 11×₹999 = ₹10,989
  const late = simulateCancellation(demo, { cancelDay: 7, hoursBeforeNextBill: 6 });
  assert.equal(late.verdict, 'too_late_for_next');
  assert.equal(late.nextChargeMinor, 19_900);
  assert.equal(late.avoidableFutureMinor, 1_098_900);

  // Day 8 (after intro charge) -> paid ₹199, avoids Day 38 ₹999 + rest (₹10,989)
  const afterIntro = simulateCancellation(demo, { cancelDay: 8 });
  assert.equal(afterIntro.paidAlreadyMinor, 19_900);
  assert.equal(afterIntro.nextBillingDay, 38);
  assert.equal(afterIntro.nextChargeMinor, 99_900);
  assert.equal(afterIntro.avoidableFutureMinor, 1_098_900);

  // Day 38 (after first regular renewal) -> paid ₹1,198, avoids remaining 10×₹999 = ₹9,990
  const afterRenewal = simulateCancellation(demo, { cancelDay: 38 });
  assert.equal(afterRenewal.paidAlreadyMinor, 119_800);
  assert.equal(afterRenewal.avoidableFutureMinor, 999_000);

  // Missing notice period -> uncertain (never invents cutoff result)
  const uncertain = simulateCancellation(
    {
      ...demo,
      cancellation: demo.cancellation
        ? { ...demo.cancellation, noticePeriodDays: null, noticePeriodHours: null }
        : undefined,
    },
    { cancelDay: 5 }
  );
  assert.equal(uncertain.verdict, 'uncertain');
  assert.equal(uncertain.avoidableFutureMinor, null);

  // Non-renewing subscription
  const nonRenewing = simulateCancellation({ ...demo, autoRenewal: false }, { cancelDay: 5 });
  assert.equal(nonRenewing.verdict, 'no_auto_renewal');
});

// 14. AnalyzeRequestSchema rejects missing consent
await test('AnalyzeRequestSchema rejects requests without explicit consentConfirmed=true', () => {
  const invalid = AnalyzeRequestSchema.safeParse({
    sourceType: 'text',
    pages: [{ pageNumber: null, text: 'Some subscription terms costing ₹999 per month.' }],
    consentConfirmed: false,
  });
  assert.equal(invalid.success, false);
});

// 15. End-to-end Express server smoke check (only when dist/ & dist-server/ exist)
const serverEntry = path.resolve(process.cwd(), 'dist-server/server/index.js');
if (fs.existsSync(serverEntry)) {
  await test('Express single-process server serves SPA, /api/health, and guards /api/analyze', async () => {
    const testPort = 3947;
    const child = spawn(process.execPath, [serverEntry], {
      env: { ...process.env, PORT: String(testPort), GEMINI_API_KEY: '', GEMINI_MODEL: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    try {
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Server failed to start in time')), 5000);
        child.stdout.on('data', (chunk) => {
          if (String(chunk).includes('Listening on')) {
            clearTimeout(timeout);
            resolve();
          }
        });
        child.on('exit', (code) => {
          clearTimeout(timeout);
          reject(new Error(`Server exited early with code ${code}`));
        });
      });

      const base = `http://127.0.0.1:${testPort}`;
      const healthRes = await fetch(`${base}/api/health`);
      assert.equal(healthRes.status, 200);
      const health = (await healthRes.json()) as { status: string; aiConfigured: boolean };
      assert.equal(health.status, 'ok');
      assert.equal(health.aiConfigured, false);

      // Consent missing -> 400
      const noConsentRes = await fetch(`${base}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceType: 'text',
          pages: [{ pageNumber: null, text: 'Monthly subscription ₹999 with auto-renewal.' }],
          consentConfirmed: false,
        }),
      });
      assert.equal(noConsentRes.status, 400);

      // Valid consent without keys -> 503 AI_NOT_CONFIGURED
      const noKeyRes = await fetch(`${base}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sourceType: 'text',
          pages: [{ pageNumber: null, text: 'Monthly subscription ₹999 with auto-renewal.' }],
          consentConfirmed: true,
        }),
      });
      assert.equal(noKeyRes.status, 503);
      const noKeyBody = (await noKeyRes.json()) as { code: string; demoAvailable: boolean };
      assert.equal(noKeyBody.code, 'AI_NOT_CONFIGURED');
      assert.equal(noKeyBody.demoAvailable, true);

      // Unknown API -> JSON 404
      const api404 = await fetch(`${base}/api/nope`);
      assert.equal(api404.status, 404);

      // SPA route -> HTML 200
      const spaRes = await fetch(`${base}/`);
      assert.equal(spaRes.status, 200, `Expected GET / to return 200, got ${spaRes.status}`);
      const html = await spaRes.text();
      assert.ok(html.includes('FinePrint'));

      // Check bundled worker asset is reachable with JS MIME type
      const assetsDir = path.resolve(process.cwd(), 'dist/assets');
      const workerFile = fs.readdirSync(assetsDir).find((f) => f.startsWith('pdf.worker-'));
      assert.ok(workerFile, 'Expected bundled PDF.js worker in dist/assets');
      const workerRes = await fetch(`${base}/assets/${workerFile}`, { method: 'HEAD' });
      assert.equal(workerRes.status, 200, `Expected worker 200, got ${workerRes.status}`);
    } finally {
      child.kill('SIGTERM');
    }
  });
}

// 16. Real PDF.js text extraction & scanned PDF detection test using generated PDF bytes
await test('PDF.js extracts text-based multi-page PDF and detects empty/scanned PDF', async () => {
  const { validatePastedText, DocumentValidationError } = await import(
    '../src/lib/textValidation.js'
  );
  // Pasted text validation rejects too-short text
  assert.throws(
    () => validatePastedText('hi'),
    (err: unknown) => err instanceof DocumentValidationError && err.code === 'EMPTY_TEXT'
  );

  // Build minimal valid 2-page PDF in memory with real PDF text operators
  function buildMinimalPdf(pageTexts: string[]): Uint8Array {
    const objects: string[] = [];
    const addObj = (body: string) => {
      objects.push(body);
      return objects.length;
    };
    const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
    const pageIds: number[] = [];
    const kidsPlaceholderIdx = addObj(''); // reserved for /Pages
    for (const txt of pageTexts) {
      const escaped = txt.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
      const stream = escaped
        ? `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`
        : '';
      const contentId = addObj(
        `<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream`
      );
      const pageId = addObj(
        `<< /Type /Page /Parent ${kidsPlaceholderIdx} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`
      );
      pageIds.push(pageId);
    }
    objects[kidsPlaceholderIdx - 1] =
      `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
    const catalogId = addObj(`<< /Type /Catalog /Pages ${kidsPlaceholderIdx} 0 R >>`);

    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];
    for (let i = 0; i < objects.length; i += 1) {
      offsets.push(Buffer.byteLength(pdf, 'utf8'));
      pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }
    const xrefStart = Buffer.byteLength(pdf, 'utf8');
    pdf += `xref\n0 ${objects.length + 1}\n`;
    pdf += '0000000000 65535 f \n';
    for (let i = 1; i <= objects.length; i += 1) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
    return new Uint8Array(Buffer.from(pdf, 'utf8'));
  }

  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const textPdfBytes = buildMinimalPdf([
    'KathaStream offers a 7-day free trial then INR 999 per month with automatic renewal.',
    'Cancel before the next billing date in Account Settings. Fees are non-refundable.',
  ]);
  const doc = await pdfjs.getDocument({ data: textPdfBytes, verbosity: 0 }).promise;
  assert.equal(doc.numPages, 2);
  const p1 = await doc.getPage(1);
  const t1 = (await p1.getTextContent()).items
    .map((item) => ('str' in item ? item.str : ''))
    .join(' ');
  const p2 = await doc.getPage(2);
  const t2 = (await p2.getTextContent()).items
    .map((item) => ('str' in item ? item.str : ''))
    .join(' ');
  assert.ok(t1.includes('7-day free trial'));
  assert.ok(t2.includes('non-refundable'));
  await doc.destroy();

  // Scanned/empty PDF yields 0 readable characters
  const scannedPdfBytes = buildMinimalPdf(['', '']);
  const scannedDoc = await pdfjs.getDocument({ data: scannedPdfBytes, verbosity: 0 }).promise;
  const sp1 = await scannedDoc.getPage(1);
  const st1 = (await sp1.getTextContent()).items
    .map((item) => ('str' in item ? item.str : ''))
    .join('')
    .trim();
  assert.equal(st1.length, 0);
  await scannedDoc.destroy();
});

// 17. Employment Offer Intelligence — Demo Fixture, CTC vs Guaranteed, Take-Home, What-If, Comparison
await test('Employment module: ₹8L CTC vs ₹6L fixed, take-home assumptions, what-if & comparison', async () => {
  const { EmploymentExtractionSchema, MultiAnalyzeRequestSchema } = await import(
    '../src/lib/employmentSchemas.js'
  );
  const {
    buildDemoEmploymentAnalysis,
    buildSampleComparisonOfferB,
  } = await import('../src/data/demoEmployment.js');
  const { estimateMonthlyTakeHome, simulateEmploymentExit } = await import(
    '../src/lib/employmentCalculator.js'
  );
  const { compareEmploymentOffers } = await import('../src/lib/employmentComparison.js');
  const { generateEmploymentHtmlReport, generateEmploymentMarkdownReport } = await import(
    '../src/lib/multiReportExporter.js'
  );

  // Zod v4 JSON schema compilation
  const empJsonSchema = z.toJSONSchema(EmploymentExtractionSchema) as Record<string, unknown>;
  assert.equal(empJsonSchema.type, 'object');

  // Multi-doc request defaults to subscription for backwards compatibility
  const defaultReq = MultiAnalyzeRequestSchema.parse({
    sourceType: 'text',
    pages: [{ pageNumber: null, text: 'Monthly subscription INR 999 with automatic renewal.' }],
    consentConfirmed: true,
  });
  assert.equal(defaultReq.documentType, 'subscription');

  const demo = buildDemoEmploymentAnalysis();
  assert.equal(demo.documentType, 'employment');
  assert.equal(demo.compensation.headlineCtcAnnualMinor, 80_000_000); // ₹8,00,000
  assert.equal(demo.computedCompensation?.guaranteedCashAnnualMinor, 60_000_000); // ₹6,00,000 (NOT ₹8L!)
  assert.equal(demo.computedCompensation?.fixedMonthlyGrossMinor, 5_000_000); // ₹50,000/mo
  assert.equal(demo.computedCompensation?.variableAnnualMinor, 10_000_000); // ₹1,00,000
  assert.equal(demo.compensation.joiningBonusMinor, 5_000_000); // ₹50,000
  assert.equal(demo.computedCompensation?.employerBenefitsAndContribAnnualMinor, 5_000_000); // ₹50,000
  assert.equal(demo.computedCompensation?.unallocatedCtcGapMinor, 0);
  assert.equal(demo.obligations.probationPeriodDays, 90);
  assert.equal(demo.obligations.noticePeriodDays, 60);
  assert.equal(demo.obligations.joiningBonusRepaymentDays, 365);
  assert.equal(demo.verificationSummary.excludedQuotes, 0);
  assert.equal(demo.verificationSummary.excludedFindings, 0);

  // Take-home estimator uses explicit assumptions
  const takeHome = estimateMonthlyTakeHome(demo.compensation, {
    includeEmployeePf: true,
    employeePfAnnualMinor: 2_160_000, // ₹1,800/mo
    professionalTaxMonthlyMinor: 20_000, // ₹200/mo
    incomeTaxAnnualMinor: 0,
    otherMonthlyDeductionsMinor: 0,
    taxRegimeLabel: 'New Regime',
  });
  assert.equal(takeHome.calculable, true);
  assert.equal(takeHome.estimatedMonthlyTakeHomeMinor, 4_800_000); // ₹48,000/mo

  // Incomplete CTC without fixed cash -> NOT calculable
  const noFixed = estimateMonthlyTakeHome(
    { ...demo.compensation, fixedAnnualMinor: null, monthlyGrossStatedMinor: null },
    {
      includeEmployeePf: true,
      employeePfAnnualMinor: 2_160_000,
      professionalTaxMonthlyMinor: 20_000,
      incomeTaxAnnualMinor: 0,
      otherMonthlyDeductionsMinor: 0,
      taxRegimeLabel: 'New Regime',
    }
  );
  assert.equal(noFixed.calculable, false);

  // What-if: resigning after 60 days (in probation & inside 365d clawback)
  const earlyExit = simulateEmploymentExit(demo, {
    joiningDate: '2026-06-01',
    resignationDate: '2026-07-31',
    servesFullNotice: true,
  });
  assert.equal(earlyExit.inProbation, true);
  assert.equal(earlyExit.joiningBonusClawbackActive, true);
  assert.equal(earlyExit.estimatedClawbackMinor, 5_000_000); // ₹50,000 clawback

  // What-if: resigning after 400 days (past probation & past 365d clawback)
  const lateExit = simulateEmploymentExit(demo, {
    joiningDate: '2026-01-01',
    resignationDate: '2027-02-05',
    servesFullNotice: true,
  });
  assert.equal(lateExit.inProbation, false);
  assert.equal(lateExit.joiningBonusClawbackActive, false);
  assert.equal(lateExit.estimatedClawbackMinor, 0);

  // Offer Comparison: Offer B has LOWER CTC (₹7.8L) but HIGHER guaranteed cash (₹6.6L) than Offer A (₹8L / ₹6L)
  const offerB = buildSampleComparisonOfferB();
  const cmp = compareEmploymentOffers(demo, offerB);
  assert.equal(cmp.higherHeadlineCtcOffer, 'A');
  assert.equal(cmp.higherGuaranteedOffer, 'B');
  assert.equal(cmp.guaranteedDiffAnnualMinor, -6_000_000); // A - B = -₹60,000
  assert.ok(cmp.caveats.some((c) => c.includes('DIFFERENT offer')));

  // Report exporter escapes XSS & labels Demo Mode
  const html = generateEmploymentHtmlReport({ ...demo, companyName: '<img src=x onerror=alert(1)>' });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;img'));
  assert.ok(html.includes('SAMPLE ANALYSIS (DEMO MODE)'));
  assert.ok(generateEmploymentMarkdownReport(demo).includes('₹6,00,000'));
});

// 18. Rental Agreement Intelligence — Demo Fixture, Costs, Escalation, Exit Simulator, Comparison
await test('Rental module: ₹15k rent, ₹45k deposit, 6m lock-in, 2m notice, 5% escalation & comparison', async () => {
  const { RentalExtractionSchema } = await import('../src/lib/rentalSchemas.js');
  const {
    buildDemoRentalAnalysis,
    buildSampleComparisonRentalB,
  } = await import('../src/data/demoRental.js');
  const { simulateRentalExit } = await import('../src/lib/rentalCalculator.js');
  const { compareRentalAgreements } = await import('../src/lib/rentalComparison.js');
  const { generateRentalHtmlReport, generateRentalMarkdownReport } = await import(
    '../src/lib/multiReportExporter.js'
  );

  // Zod v4 JSON schema compilation
  const rentJsonSchema = z.toJSONSchema(RentalExtractionSchema) as Record<string, unknown>;
  assert.equal(rentJsonSchema.type, 'object');

  const demo = buildDemoRentalAnalysis();
  assert.equal(demo.documentType, 'rental');
  assert.equal(demo.financials.monthlyRentMinor, 1_500_000); // ₹15,000
  assert.equal(demo.deposit.depositAmountMinor, 4_500_000); // ₹45,000
  assert.equal(demo.tenancy.lockInMonths, 6);
  assert.equal(demo.tenancy.noticePeriodMonths, 2);
  assert.equal(demo.financials.annualEscalationPercent, 5);
  assert.equal(demo.deposit.refundDeadlineDays, 30);
  assert.equal(demo.verificationSummary.excludedQuotes, 0);
  assert.equal(demo.verificationSummary.excludedFindings, 0);

  // Deterministic cost projections
  assert.equal(demo.computedCosts?.initialUpfrontMinor, 6_000_000); // ₹45k + ₹15k = ₹60k
  assert.equal(demo.computedCosts?.totalSixMonthsRentAndMaintMinor, 9_000_000); // ₹90k
  assert.equal(demo.computedCosts?.totalTwelveMonthsRentAndMaintMinor, 18_000_000); // ₹1.8L
  assert.equal(demo.computedCosts?.yearTwoMonthlyRentWithEscalationMinor, 1_575_000); // ₹15,750
  assert.equal(demo.computedCosts?.yearTwoAnnualEscalationImpactMinor, 900_000); // ₹9,000

  // Exit simulator: Month 2 (inside 6-month lock-in) with full notice
  const lockInExit = simulateRentalExit(demo, {
    moveOutMonth: 2,
    givesFullNotice: true,
    assumedDamageDeductionMinor: 0,
  });
  assert.equal(lockInExit.inLockIn, true);
  assert.equal(lockInExit.remainingLockInMonths, 4);
  assert.equal(lockInExit.remainingLockInObligationMinor, 6_000_000); // ₹60k
  assert.equal(lockInExit.estimatedRefundableDepositMinor, 0);
  assert.equal(lockInExit.estimatedAdditionalOutOfPocketMinor, 1_500_000); // ₹15k beyond deposit

  // Exit simulator: Month 8 (past lock-in) WITHOUT notice -> 2 months notice = ₹30k
  const noNoticeExit = simulateRentalExit(demo, {
    moveOutMonth: 8,
    givesFullNotice: false,
    assumedDamageDeductionMinor: 500_000, // ₹5,000 damage
  });
  assert.equal(noNoticeExit.inLockIn, false);
  assert.equal(noNoticeExit.noticeObligationMinor, 3_000_000); // ₹30k
  assert.equal(noNoticeExit.totalEstimatedExitCostMinor, 3_500_000); // ₹35k
  assert.equal(noNoticeExit.estimatedRefundableDepositMinor, 1_000_000); // ₹10k remaining

  // Exit simulator: Month 8 with full notice & zero damage -> full ₹45k deposit expected
  const cleanExit = simulateRentalExit(demo, {
    moveOutMonth: 8,
    givesFullNotice: true,
    assumedDamageDeductionMinor: 0,
  });
  assert.equal(cleanExit.totalEstimatedExitCostMinor, 0);
  assert.equal(cleanExit.estimatedRefundableDepositMinor, 4_500_000);

  // Agreement comparison
  const draftB = buildSampleComparisonRentalB();
  const cmp = compareRentalAgreements(demo, draftB);
  assert.equal(cmp.monthlyRentDiffMinor, 100_000); // +₹1,000/mo
  assert.equal(cmp.depositDiffMinor, 1_500_000); // +₹15,000 deposit
  assert.ok(cmp.rows.some((r) => r.label === 'Lock-in period' && r.changed));

  // Report exporter escapes XSS & labels Demo Mode
  const html = generateRentalHtmlReport({ ...demo, propertyLabel: '<script>x</script>' });
  assert.ok(!html.includes('<script>x'));
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('SAMPLE ANALYSIS (DEMO MODE)'));
  assert.ok(generateRentalMarkdownReport(demo).includes('₹45,000'));
});

// 19. Verify Claude's new module adapters map EVERY expected section & finding group ID
await test('Claude fineprint-ui EmploymentUI & RentalUI adapters supply all contract keys', async () => {
  const { buildDemoEmploymentAnalysis, buildSampleComparisonOfferB } = await import(
    '../src/data/demoEmployment.js'
  );
  const { buildDemoRentalAnalysis, buildSampleComparisonRentalB } = await import(
    '../src/data/demoRental.js'
  );
  const {
    mapEmploymentToModuleProps,
    DEFAULT_EMPLOYMENT_SIM_STATE,
  } = await import('../src/components/modules/employmentModuleAdapter.js');
  const {
    mapRentalToModuleProps,
    DEFAULT_RENTAL_SIM_STATE,
  } = await import('../src/components/modules/rentalModuleAdapter.js');

  const empMapped = mapEmploymentToModuleProps(
    buildDemoEmploymentAnalysis(),
    buildSampleComparisonOfferB(),
    DEFAULT_EMPLOYMENT_SIM_STATE
  );
  for (const id of ['overview', 'ctc', 'guaranteed', 'conditional', 'noncash', 'bonuses', 'monthly']) {
    assert.ok(empMapped.sections[id]?.length > 0, `Missing employment section ${id}`);
  }
  for (const gid of ['notice', 'bond', 'risks']) {
    assert.ok(Array.isArray(empMapped.findings[gid]) && empMapped.findings[gid].length > 0, `Missing employment findings ${gid}`);
  }
  assert.ok(empMapped.sections.guaranteed[0].value.includes('6,00,000'));
  assert.ok(empMapped.sections.ctc[0].value.includes('8,00,000'));
  assert.ok(empMapped.fields.length >= 6);
  assert.ok(empMapped.results.length >= 6);
  assert.ok(empMapped.comparison && empMapped.comparison.rows.length >= 10);

  const rentMapped = mapRentalToModuleProps(
    buildDemoRentalAnalysis(),
    buildSampleComparisonRentalB(),
    DEFAULT_RENTAL_SIM_STATE
  );
  for (const id of ['overview', 'escalation', 'maintenance', 'deposit']) {
    assert.ok(rentMapped.sections[id]?.length > 0, `Missing rental section ${id}`);
  }
  for (const gid of ['lockin', 'risks']) {
    assert.ok(Array.isArray(rentMapped.findings[gid]) && rentMapped.findings[gid].length > 0, `Missing rental findings ${gid}`);
  }
  assert.ok(rentMapped.fields.length >= 3);
  assert.ok(rentMapped.results.length >= 8);
  assert.ok(rentMapped.comparison && rentMapped.comparison.rows.length >= 9);

  // Ensure all 6 Claude files exist in src/components/fineprint-ui/
  for (const f of ['ModuleSwitcher.tsx', 'ModuleLayout.tsx', 'EmploymentUI.tsx', 'RentalUI.tsx', 'moduleTypes.ts', 'modules.css']) {
    assert.ok(fs.existsSync(path.resolve(process.cwd(), 'src/components/fineprint-ui', f)), `Missing ${f}`);
  }
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
