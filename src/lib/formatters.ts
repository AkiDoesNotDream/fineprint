import type { BillingInterval } from '../types/subscription.js';

const CURRENCY_DECIMALS: Record<string, number> = {
  BHD: 3,
  CLP: 0,
  IDR: 0,
  JPY: 0,
  KRW: 0,
  KWD: 3,
  OMR: 3,
  VND: 0,
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  AUD: 'A$',
  CAD: 'C$',
  SGD: 'S$',
  AED: 'AED ',
  CHF: 'CHF ',
};

export function getCurrencyDecimals(currency: string | null | undefined): number {
  if (!currency) return 2;
  const code = currency.trim().toUpperCase();
  return CURRENCY_DECIMALS[code] ?? 2;
}

export function getMinorUnitFactor(currency: string | null | undefined): number {
  return 10 ** getCurrencyDecimals(currency);
}

/**
 * Formats an integer minor-unit amount (e.g., 99900 paise -> "₹999.00" or "₹999").
 * Never introduces floating-point accumulation errors.
 */
export function formatMinorCurrency(
  amountMinor: number | null | undefined,
  currency: string | null | undefined,
  options?: { trimZeroFraction?: boolean }
): string {
  if (amountMinor === null || amountMinor === undefined || !Number.isFinite(amountMinor)) {
    return 'Not specified';
  }
  const code = (currency || 'UNKNOWN').trim().toUpperCase();
  const decimals = getCurrencyDecimals(code);
  const rounded = Math.round(amountMinor);
  const isNegative = rounded < 0;
  const absVal = Math.abs(rounded);

  let numberText: string;
  if (decimals === 0) {
    numberText = formatGrouping(String(absVal), code);
  } else {
    const divisor = 10 ** decimals;
    const major = Math.floor(absVal / divisor);
    const minor = absVal % divisor;
    const majorGrouped = formatGrouping(String(major), code);
    const minorPadded = String(minor).padStart(decimals, '0');
    if (options?.trimZeroFraction && minor === 0) {
      numberText = majorGrouped;
    } else {
      numberText = `${majorGrouped}.${minorPadded}`;
    }
  }

  const symbol = CURRENCY_SYMBOLS[code];
  const prefix = isNegative ? '-' : '';
  if (symbol) {
    return `${prefix}${symbol}${numberText}`;
  }
  if (code === 'UNKNOWN') {
    return `${prefix}${numberText}`;
  }
  return `${prefix}${code} ${numberText}`;
}

function formatGrouping(digits: string, currencyCode: string): string {
  if (digits.length <= 3) return digits;
  if (currencyCode === 'INR') {
    const lastThree = digits.slice(-3);
    const rest = digits.slice(0, -3);
    const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    return `${groupedRest},${lastThree}`;
  }
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function formatIntervalLabel(interval: BillingInterval): string {
  switch (interval) {
    case 'weekly':
      return 'week';
    case 'monthly':
      return 'month';
    case 'quarterly':
      return 'quarter';
    case 'yearly':
      return 'year';
    case 'one_time':
      return 'one-time';
    case 'unknown':
    default:
      return 'unspecified period';
  }
}

export function formatIntervalAdjective(interval: BillingInterval): string {
  switch (interval) {
    case 'weekly':
      return 'weekly';
    case 'monthly':
      return 'monthly';
    case 'quarterly':
      return 'quarterly';
    case 'yearly':
      return 'annual';
    case 'one_time':
      return 'one-time';
    case 'unknown':
    default:
      return 'unspecified';
  }
}
