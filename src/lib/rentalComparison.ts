import type {
  RentalAgreementComparison,
  RentalAnalysis,
  RentalComparisonRow,
} from '../types/rental.js';
import { formatMinorCurrency } from './formatters.js';

function labelFor(a: RentalAnalysis, fallback: string): string {
  return a.propertyLabel?.trim() || a.landlordName?.trim() || fallback;
}

function fmtMoney(minor: number | null | undefined, currency: string | null): string {
  if (minor === null || minor === undefined) return 'Not specified';
  return formatMinorCurrency(minor, currency, { trimZeroFraction: true });
}

export function compareRentalAgreements(
  a: RentalAnalysis,
  b: RentalAnalysis
): RentalAgreementComparison {
  const agreementALabel = labelFor(a, 'Agreement A');
  const agreementBLabel = labelFor(b, 'Agreement B');

  const currA = a.currency?.trim().toUpperCase() || null;
  const currB = b.currency?.trim().toUpperCase() || null;
  const currencyComparable = Boolean(currA && currB && currA === currB);

  const rentA = a.financials.monthlyRentMinor;
  const rentB = b.financials.monthlyRentMinor;
  const depA = a.deposit.depositAmountMinor ?? a.financials.securityDepositMinor;
  const depB = b.deposit.depositAmountMinor ?? b.financials.securityDepositMinor;
  const upA = a.computedCosts?.initialUpfrontMinor ?? null;
  const upB = b.computedCosts?.initialUpfrontMinor ?? null;

  const monthlyRentDiffMinor =
    currencyComparable && rentA !== null && rentB !== null ? rentB - rentA : null;
  const depositDiffMinor =
    currencyComparable && depA !== null && depB !== null ? depB - depA : null;
  const upfrontDiffMinor =
    currencyComparable && upA !== null && upB !== null ? upB - upA : null;

  const fmtPct = (v: number | null) => (v !== null ? `${v}% / year` : 'Not specified');
  const fmtMonths = (v: number | null) =>
    v !== null ? `${v} month${v === 1 ? '' : 's'}` : 'Not specified';
  const fmtDays = (v: number | null) =>
    v !== null ? `${v} day${v === 1 ? '' : 's'}` : 'Not specified';

  const makeRow = (
    label: string,
    valA: string,
    valB: string,
    note: string
  ): RentalComparisonRow => ({
    label,
    agreementAValue: valA,
    agreementBValue: valB,
    changed: valA.trim().toLowerCase() !== valB.trim().toLowerCase(),
    note,
  });

  const rows: RentalComparisonRow[] = [
    makeRow(
      'Monthly rent',
      fmtMoney(rentA, currA),
      fmtMoney(rentB, currB),
      monthlyRentDiffMinor === null
        ? 'Cannot compare rent delta.'
        : monthlyRentDiffMinor === 0
          ? 'Unchanged.'
          : `Agreement B is ${fmtMoney(Math.abs(monthlyRentDiffMinor), currA)} ${monthlyRentDiffMinor > 0 ? 'higher' : 'lower'} per month.`
    ),
    makeRow(
      'Security deposit',
      fmtMoney(depA, currA),
      fmtMoney(depB, currB),
      depositDiffMinor === null
        ? 'Cannot compare deposit delta.'
        : depositDiffMinor === 0
          ? 'Unchanged.'
          : `Agreement B holds ${fmtMoney(Math.abs(depositDiffMinor), currA)} ${depositDiffMinor > 0 ? 'more' : 'less'} deposit.`
    ),
    makeRow(
      'Upfront cash required',
      fmtMoney(upA, currA),
      fmtMoney(upB, currB),
      'Includes deposit, first/advance rent, maintenance, and brokerage if stated.'
    ),
    makeRow(
      'Lock-in period',
      fmtMonths(a.tenancy.lockInMonths),
      fmtMonths(b.tenancy.lockInMonths),
      'Exiting during lock-in increases financial exposure.'
    ),
    makeRow(
      'Notice period',
      fmtMonths(a.tenancy.noticePeriodMonths),
      fmtMonths(b.tenancy.noticePeriodMonths),
      'Advance notice required before moving out.'
    ),
    makeRow(
      'Annual rent escalation',
      fmtPct(a.financials.annualEscalationPercent),
      fmtPct(b.financials.annualEscalationPercent),
      'Compounding impact on Year 2+ rent.'
    ),
    makeRow(
      'Maintenance responsibilities',
      a.tenancy.maintenanceResponsibilitiesSummary || 'Not specified',
      b.tenancy.maintenanceResponsibilitiesSummary || 'Not specified',
      'Check tenant vs landlord repair boundaries.'
    ),
    makeRow(
      'Deposit refund deadline',
      fmtDays(a.deposit.refundDeadlineDays),
      fmtDays(b.deposit.refundDeadlineDays),
      'Number of days after handover to return the deposit.'
    ),
    makeRow(
      'Termination & refund conditions',
      a.deposit.refundConditionsSummary || a.tenancy.terminationSummary || 'Not specified',
      b.deposit.refundConditionsSummary || b.tenancy.terminationSummary || 'Not specified',
      'Confirm permitted deductions and inspection steps.'
    ),
  ];

  const changedCount = rows.filter((r) => r.changed).length;
  const caveats: string[] = [];
  if (!currencyComparable) {
    caveats.push(
      'Agreements use different or missing currencies; numeric deltas are withheld.'
    );
  }
  caveats.push(
    'Review exact wording of damage, painting, and inspection clauses — two agreements with the same headline rent can have very different deposit risk.'
  );

  const summary =
    changedCount === 0
      ? 'No material differences detected across the extracted comparison metrics.'
      : `${changedCount} of ${rows.length} key terms differ between ${agreementALabel} and ${agreementBLabel}.`;

  return {
    agreementALabel,
    agreementBLabel,
    currencyComparable,
    monthlyRentDiffMinor,
    depositDiffMinor,
    upfrontDiffMinor,
    summary,
    rows,
    caveats,
  };
}
