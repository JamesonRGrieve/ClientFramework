// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/entitlements', () => {
  it('publishes the plan section, its data, and the extension that mounts it', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'PRODUCTS_PATH',
        'PlanSeats',
        'ProductSchema',
        'SEATS_PATH',
        'SeatSchema',
        'entitlementsExtension',
        'giveSeat',
        'limitText',
        'priceOf',
        'takeBackSeat',
        'useProducts',
        'useSeats',
      ].sort(),
    );
    expect(published.SEATS_PATH).toBe('/v1/entitlement/seats');
    expect(published.PRODUCTS_PATH).toBe('/v1/entitlement/products');
  });

  it('prices a product in its currency', () => {
    expect(published.priceOf({ amount: '49.00', currency: 'USD' }, 'en-US')).toBe('$49.00');
  });
});
