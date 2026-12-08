// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entitlementsExtension as registered } from 'zephyrex/extensions/entitlements';
import { entitlementsExtension } from './extension';

describe('entitlementsExtension', () => {
  it('is the registered extension, with Plan and seats for everyone signed in', () => {
    const extension = entitlementsExtension();
    expect(extension).toMatchObject({ name: registered.name, displayName: registered.displayName });
    expect(extension.managementTabs).toEqual([
      expect.objectContaining({ id: 'plan', label: 'Plan and seats', priority: 80 }),
    ]);
    expect(extension.managementTabs?.[0]).not.toHaveProperty('requireRole');
  });
});
