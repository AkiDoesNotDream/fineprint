import type {
  ComparisonMetricRow,
  EmploymentAnalysis,
  EmploymentOfferComparison,
} from '../types/employment.js';
import { formatMinorCurrency } from './formatters.js';

function labelFor(offer: EmploymentAnalysis, fallback: string): string {
  const parts = [offer.companyName, offer.roleTitle].filter(Boolean);
  return parts.length > 0 ? parts.join(' — ') : fallback;
}

function fmtMoney(
  minor: number | null | undefined,
  currency: string | null | undefined
): string {
  if (minor === null || minor === undefined) return 'Not specified';
  return formatMinorCurrency(minor, currency, { trimZeroFraction: true });
}

function fmtDays(days: number | null | undefined): string {
  if (days === null || days === undefined) return 'Not specified';
  return `${days} day${days === 1 ? '' : 's'}`;
}

/**
 * Compares two EmploymentAnalysis objects side-by-side.
 * Explicitly prioritizes guaranteed annual cash compensation over headline CTC.
 */
export function compareEmploymentOffers(
  offerA: EmploymentAnalysis,
  offerB: EmploymentAnalysis
): EmploymentOfferComparison {
  const offerALabel = labelFor(offerA, 'Offer A');
  const offerBLabel = labelFor(offerB, 'Offer B');

  const currA = offerA.currency?.trim().toUpperCase() || null;
  const currB = offerB.currency?.trim().toUpperCase() || null;
  const currencyComparable = Boolean(currA && currB && currA === currB);

  const guarA = offerA.computedCompensation?.guaranteedCashAnnualMinor ?? offerA.compensation.fixedAnnualMinor;
  const guarB = offerB.computedCompensation?.guaranteedCashAnnualMinor ?? offerB.compensation.fixedAnnualMinor;

  const ctcA = offerA.compensation.headlineCtcAnnualMinor;
  const ctcB = offerB.compensation.headlineCtcAnnualMinor;

  let higherGuaranteedOffer: EmploymentOfferComparison['higherGuaranteedOffer'] = 'inconclusive';
  let guaranteedDiffAnnualMinor: number | null = null;
  if (currencyComparable && guarA !== null && guarB !== null) {
    guaranteedDiffAnnualMinor = guarA - guarB;
    higherGuaranteedOffer =
      guarA > guarB ? 'A' : guarB > guarA ? 'B' : 'tie';
  }

  let higherHeadlineCtcOffer: EmploymentOfferComparison['higherHeadlineCtcOffer'] = 'inconclusive';
  let headlineCtcDiffAnnualMinor: number | null = null;
  if (currencyComparable && ctcA !== null && ctcB !== null) {
    headlineCtcDiffAnnualMinor = ctcA - ctcB;
    higherHeadlineCtcOffer =
      ctcA > ctcB ? 'A' : ctcB > ctcA ? 'B' : 'tie';
  }

  const varA = offerA.computedCompensation?.variableAnnualMinor ?? offerA.compensation.variableAnnualMinor;
  const varB = offerB.computedCompensation?.variableAnnualMinor ?? offerB.compensation.variableAnnualMinor;
  const benA = offerA.computedCompensation?.employerBenefitsAndContribAnnualMinor;
  const benB = offerB.computedCompensation?.employerBenefitsAndContribAnnualMinor;

  const rows: ComparisonMetricRow[] = [
    {
      label: 'Guaranteed annual cash (fixed)',
      offerAValue: fmtMoney(guarA, currA),
      offerBValue: fmtMoney(guarB, currB),
      note:
        higherGuaranteedOffer === 'tie'
          ? 'Equal guaranteed cash pay.'
          : higherGuaranteedOffer === 'A'
            ? `${offerALabel} pays ${fmtMoney(Math.abs(guaranteedDiffAnnualMinor ?? 0), currA)} more guaranteed per year.`
            : higherGuaranteedOffer === 'B'
              ? `${offerBLabel} pays ${fmtMoney(Math.abs(guaranteedDiffAnnualMinor ?? 0), currB)} more guaranteed per year.`
              : 'Cannot compare without matching currencies and stated fixed pay.',
    },
    {
      label: 'Headline CTC (advertised)',
      offerAValue: fmtMoney(ctcA, currA),
      offerBValue: fmtMoney(ctcB, currB),
      note: 'Includes conditional pay/benefits — do not compare headline CTC alone.',
    },
    {
      label: 'Variable / performance pay',
      offerAValue: fmtMoney(varA, currA),
      offerBValue: fmtMoney(varB, currB),
      note: 'Conditional on performance or company targets.',
    },
    {
      label: 'Joining bonus (one-time)',
      offerAValue: fmtMoney(offerA.compensation.joiningBonusMinor, currA),
      offerBValue: fmtMoney(offerB.compensation.joiningBonusMinor, currB),
      note: 'Check repayment/clawback duration before counting as net gain.',
    },
    {
      label: 'Employer benefits & PF/gratuity',
      offerAValue: fmtMoney(benA, currA),
      offerBValue: fmtMoney(benB, currB),
      note: 'Non-take-home statutory contributions and benefits.',
    },
    {
      label: 'Probation period',
      offerAValue: fmtDays(offerA.obligations.probationPeriodDays),
      offerBValue: fmtDays(offerB.obligations.probationPeriodDays),
      note: 'Shorter probation generally reduces early-tenure uncertainty.',
    },
    {
      label: 'Notice period',
      offerAValue: fmtDays(offerA.obligations.noticePeriodDays),
      offerBValue: fmtDays(offerB.obligations.noticePeriodDays),
      note: 'Longer notice can slow switching to future roles.',
    },
    {
      label: 'Service bond / commitment',
      offerAValue:
        offerA.obligations.serviceBondDurationDays !== null
          ? `${fmtDays(offerA.obligations.serviceBondDurationDays)}${offerA.obligations.serviceBondPenaltyMinor !== null ? ` (${fmtMoney(offerA.obligations.serviceBondPenaltyMinor, offerA.obligations.serviceBondPenaltyCurrency ?? currA)})` : ''}`
          : offerA.obligations.serviceBondSummary || 'None stated',
      offerBValue:
        offerB.obligations.serviceBondDurationDays !== null
          ? `${fmtDays(offerB.obligations.serviceBondDurationDays)}${offerB.obligations.serviceBondPenaltyMinor !== null ? ` (${fmtMoney(offerB.obligations.serviceBondPenaltyMinor, offerB.obligations.serviceBondPenaltyCurrency ?? currB)})` : ''}`
          : offerB.obligations.serviceBondSummary || 'None stated',
      note: 'Verify exact recovery conditions before signing.',
    },
    {
      label: 'Bonus repayment window',
      offerAValue: fmtDays(offerA.obligations.joiningBonusRepaymentDays),
      offerBValue: fmtDays(offerB.obligations.joiningBonusRepaymentDays),
      note: 'Clawback period if leaving early.',
    },
    {
      label: 'Non-compete / IP / restrictions',
      offerAValue:
        [offerA.obligations.nonCompeteSummary, offerA.obligations.ipAssignmentSummary]
          .filter(Boolean)
          .join(' | ') || 'Not specified',
      offerBValue:
        [offerB.obligations.nonCompeteSummary, offerB.obligations.ipAssignmentSummary]
          .filter(Boolean)
          .join(' | ') || 'Not specified',
      note: 'Review outside-work and post-exit clauses carefully.',
    },
  ];

  const caveats: string[] = [];
  if (!currencyComparable) {
    caveats.push(
      'Offers use different or missing currencies; no automatic FX conversion was applied.'
    );
  }
  if (
    higherGuaranteedOffer !== 'inconclusive' &&
    higherHeadlineCtcOffer !== 'inconclusive' &&
    higherGuaranteedOffer !== higherHeadlineCtcOffer
  ) {
    caveats.push(
      'Headline CTC points to a DIFFERENT offer than guaranteed annual cash compensation — examine variable pay, bonuses, and benefits closely.'
    );
  }
  caveats.push(
    'Comparison reflects only extracted terms; verify unwritten policies (leave, ESOP vesting, health insurance caps) before deciding.'
  );

  let summary = '';
  if (higherGuaranteedOffer === 'A') {
    summary = `${offerALabel} provides higher guaranteed annual cash compensation by ${fmtMoney(Math.abs(guaranteedDiffAnnualMinor ?? 0), currA)}${higherHeadlineCtcOffer === 'B' ? ', even though Offer B advertises a higher headline CTC' : ''}.`;
  } else if (higherGuaranteedOffer === 'B') {
    summary = `${offerBLabel} provides higher guaranteed annual cash compensation by ${fmtMoney(Math.abs(guaranteedDiffAnnualMinor ?? 0), currB)}${higherHeadlineCtcOffer === 'A' ? ', even though Offer A advertises a higher headline CTC' : ''}.`;
  } else if (higherGuaranteedOffer === 'tie') {
    summary = `Both offers list identical guaranteed annual cash compensation (${fmtMoney(guarA, currA)}). Compare notice period, probation, bonus clawback, and benefits next.`;
  } else {
    summary = 'Guaranteed compensation cannot be conclusively ranked because fixed cash pay or matching currency is missing in one or both offers.';
  }

  return {
    offerALabel,
    offerBLabel,
    currencyComparable,
    higherGuaranteedOffer,
    guaranteedDiffAnnualMinor,
    higherHeadlineCtcOffer,
    headlineCtcDiffAnnualMinor,
    summary,
    rows,
    caveats,
  };
}
