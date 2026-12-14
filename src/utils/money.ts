import type { CurrencyCode, NumberFormatLocale, TransactionType } from '../types/finance';

/**
 * Centralized Integer-Based Monetary Engine
 * All values are stored and calculated in minor units (e.g., paise for INR, cents for USD).
 * Zero floating-point accumulation errors.
 */

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; decimals: number; label: string; defaultRateFromINR: number }
> = {
  INR: { symbol: '₹', decimals: 2, label: 'Indian Rupee (INR)', defaultRateFromINR: 1 },
  USD: { symbol: '$', decimals: 2, label: 'US Dollar (USD)', defaultRateFromINR: 0.0119 },
  EUR: { symbol: '€', decimals: 2, label: 'Euro (EUR)', defaultRateFromINR: 0.011 },
  GBP: { symbol: '£', decimals: 2, label: 'British Pound (GBP)', defaultRateFromINR: 0.0094 },
  JPY: { symbol: '¥', decimals: 0, label: 'Japanese Yen (JPY)', defaultRateFromINR: 1.82 },
  AUD: { symbol: 'A$', decimals: 2, label: 'Australian Dollar (AUD)', defaultRateFromINR: 0.0184 },
  CAD: { symbol: 'C$', decimals: 2, label: 'Canadian Dollar (CAD)', defaultRateFromINR: 0.0167 },
  SGD: { symbol: 'S$', decimals: 2, label: 'Singapore Dollar (SGD)', defaultRateFromINR: 0.016 },
};

export function getMinorFactor(currency: CurrencyCode = 'INR'): number {
  const decimals = CURRENCY_META[currency]?.decimals ?? 2;
  return 10 ** decimals;
}

/**
 * Safely converts a user decimal string/number (e.g., "1250.50") to integer minor units (125050).
 */
export function toMinorUnits(input: string | number, currency: CurrencyCode = 'INR'): number {
  const factor = getMinorFactor(currency);
  const cleaned = typeof input === 'number' ? String(input) : input.replace(/[^0-9.-]/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '.') return 0;

  const isNegative = cleaned.startsWith('-');
  const unsigned = isNegative ? cleaned.slice(1) : cleaned;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const decimals = CURRENCY_META[currency]?.decimals ?? 2;

  const wholeInt = parseInt(wholePart || '0', 10);
  if (Number.isNaN(wholeInt)) return 0;

  if (decimals === 0) {
    return isNegative ? -wholeInt : wholeInt;
  }

  const paddedFrac = (fracPart + '0'.repeat(decimals)).slice(0, decimals);
  const fracInt = parseInt(paddedFrac, 10) || 0;
  const total = wholeInt * factor + fracInt;
  return isNegative ? -total : total;
}

export function fromMinorUnits(minor: number, currency: CurrencyCode = 'INR'): number {
  const factor = getMinorFactor(currency);
  return Math.round(minor) / factor;
}

export function formatMoney(
  minor: number,
  currency: CurrencyCode = 'INR',
  locale: NumberFormatLocale = 'en-IN',
  options?: { compact?: boolean; showSign?: boolean }
): string {
  const safeMinor = Number.isFinite(minor) ? Math.round(minor) : 0;
  const value = fromMinorUnits(safeMinor, currency);
  const decimals = CURRENCY_META[currency]?.decimals ?? 2;

  if (options?.compact && Math.abs(value) >= 100000) {
    const formatted = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(Math.abs(value));
    const sign = safeMinor < 0 ? '-' : options?.showSign && safeMinor > 0 ? '+' : '';
    return `${sign}${formatted}`;
  }

  const formatted = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: safeMinor % getMinorFactor(currency) === 0 ? 0 : decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(value));

  const sign = safeMinor < 0 ? '-' : options?.showSign && safeMinor > 0 ? '+' : '';
  return `${sign}${formatted}`;
}

export function convertMinorUnits(
  amountMinor: number,
  fromCurrency: CurrencyCode,
  toCurrency: CurrencyCode,
  ratesFromINR?: Record<string, number>
): number {
  if (fromCurrency === toCurrency) return Math.round(amountMinor);
  const fromRate = ratesFromINR?.[fromCurrency] ?? CURRENCY_META[fromCurrency]?.defaultRateFromINR ?? 1;
  const toRate = ratesFromINR?.[toCurrency] ?? CURRENCY_META[toCurrency]?.defaultRateFromINR ?? 1;
  if (fromRate <= 0) return Math.round(amountMinor);

  const fromValue = fromMinorUnits(amountMinor, fromCurrency);
  const inInr = fromValue / fromRate;
  const targetValue = inInr * toRate;
  return Math.round(targetValue * getMinorFactor(toCurrency));
}

export function safeSum(values: number[]): number {
  return values.reduce((acc, val) => acc + (Number.isFinite(val) ? Math.round(val) : 0), 0);
}

/**
 * Returns percentage in integer basis points (10000 bps = 100.00%).
 */
export function ratioBps(numeratorMinor: number, denominatorMinor: number): number {
  if (denominatorMinor <= 0) return 0;
  return Math.round((numeratorMinor * 10000) / denominatorMinor);
}

export function bpsToPercent(bps: number): number {
  return Math.round(bps) / 100;
}

/**
 * Computes exact signed balance effects for source and destination accounts.
 * Transfers never count as income or expenses.
 */
export function computeTransactionBalanceEffects(
  type: TransactionType,
  amountMinor: number,
  accountId: string,
  toAccountId?: string
): Array<{ accountId: string; deltaMinor: number }> {
  const amt = Math.abs(Math.round(amountMinor));
  if (amt === 0) return [];

  if (type === 'income' || type === 'refund') {
    return [{ accountId, deltaMinor: amt }];
  }
  if (type === 'expense') {
    return [{ accountId, deltaMinor: -amt }];
  }
  if (type === 'transfer' && toAccountId && toAccountId !== accountId) {
    return [
      { accountId, deltaMinor: -amt },
      { accountId: toAccountId, deltaMinor: amt },
    ];
  }
  return [];
}
