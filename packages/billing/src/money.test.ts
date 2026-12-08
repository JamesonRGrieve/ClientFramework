// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { formatUsd, isDecimal, sumAmounts } from './money';

describe('sumAmounts', () => {
  it('adds decimal amounts exactly, to the longest fraction among them', () => {
    expect(sumAmounts(['0.1', '0.2'])).toBe('0.3');
    expect(sumAmounts(['1.250000', '0.000125', '12.5'])).toBe('13.750125');
    expect(sumAmounts(['0.10', '0.005'])).toBe('0.105');
    expect(sumAmounts(['-0.5', '0.25'])).toBe('-0.25');
    expect(sumAmounts([])).toBe('0');
  });
});

describe('formatUsd', () => {
  it('shows every place the server gave, and at least cents', () => {
    expect(formatUsd('1234.5', 'en-US')).toBe('$1,234.50');
    expect(formatUsd('0.000125', 'en-US')).toBe('$0.000125');
    expect(formatUsd('12', 'en-US')).toBe('$12.00');
    expect(formatUsd('1.250000', 'en-US')).toBe('$1.25');
  });

  it('keeps the sign of an amount under a dollar', () => {
    expect(formatUsd('-0.25', 'en-US')).toBe('-$0.25');
    expect(formatUsd('-3.5', 'en-US')).toBe('-$3.50');
  });

  it('reads only the decimal text the server writes', () => {
    expect(isDecimal('12.50')).toBe(true);
    expect(isDecimal('-0.1')).toBe(true);
    expect(isDecimal('1e-7')).toBe(false);
    expect(isDecimal('12.')).toBe(false);
  });
});
