// SPDX-License-Identifier: AGPL-3.0-or-later
// Exact sums and display of the server's decimal amounts. A cost is a Decimal on the server and a
// string on the wire ("0.000125"); it is never read as a float, so totals stay exact to the last place.

const DIGITS = /^\d+$/u;
const CENTS_PLACES = 2;
const NOTHING = 0n;
const BASE = 10n;

/** Whether `text` is a decimal amount as the server writes it: digits, and an optional fraction ("-12.50"). */
export function isDecimal(text: string): boolean {
  const parts = (text.startsWith('-') ? text.slice(1) : text).split('.');
  return parts.length <= 2 && parts.every((part) => DIGITS.test(part));
}

interface Scaled {
  units: bigint;
  places: number;
}

function scaled(amount: string): Scaled {
  const negative = amount.startsWith('-');
  const [whole = '0', fraction = ''] = (negative ? amount.slice(1) : amount).split('.');
  const units = BigInt(`${whole}${fraction}`);
  return { units: negative ? -units : units, places: fraction.length };
}

function written({ units, places }: Scaled): string {
  const negative = units < NOTHING;
  const digits = (negative ? -units : units).toString().padStart(places + 1, '0');
  const whole = digits.slice(0, digits.length - places);
  const fraction = digits.slice(digits.length - places);
  return `${negative ? '-' : ''}${whole}${places > 0 ? `.${fraction}` : ''}`;
}

/** The exact sum of decimal amounts, to the longest fraction among them ("0.10" + "0.005" → "0.105"). */
export function sumAmounts(amounts: readonly string[]): string {
  const parts = amounts.map(scaled);
  const places = Math.max(0, ...parts.map((part) => part.places));
  const units = parts.reduce((total, part) => total + part.units * BASE ** BigInt(places - part.places), NOTHING);
  return written({ units, places });
}

/**
 * A USD amount for people, in `locale`, to every place the server gave and at least cents:
 * "1234.5" → "$1,234.50", "0.000125" → "$0.000125". Formatted from the string, never a float.
 */
export function formatUsd(amount: string, locale?: string): string {
  const { units, places } = scaled(amount);
  const negative = units < NOTHING;
  const digits = (negative ? -units : units).toString().padStart(places + 1, '0');
  const whole = BigInt(digits.slice(0, digits.length - places));
  const fraction = digits
    .slice(digits.length - places)
    .replace(/0+$/u, '')
    .padEnd(CENTS_PLACES, '0');
  const format = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', minimumFractionDigits: CENTS_PLACES });
  const shown = format
    .formatToParts(negative ? -whole : whole)
    .map((part) => (part.type === 'fraction' ? fraction : part.value))
    .join('');
  // -0 has no sign as a bigint, so an amount under a dollar that is negative gets its sign here.
  return negative && whole === NOTHING ? `-${shown}` : shown;
}
