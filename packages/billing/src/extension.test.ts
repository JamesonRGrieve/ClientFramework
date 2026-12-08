// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { billingExtension as registered } from 'zephyrex/extensions';
import { billingExtension } from './extension';

describe('billingExtension', () => {
  it('is the registered extension, with Spend as a section every signed-in user sees', () => {
    expect(billingExtension).toMatchObject({ name: registered.name, displayName: registered.displayName });
    expect(billingExtension.managementTabs).toEqual([
      expect.objectContaining({ id: 'spend', label: 'Spend', priority: 82 }),
    ]);
    expect(billingExtension.managementTabs?.[0]?.requireRole).toBeUndefined();
  });
});
