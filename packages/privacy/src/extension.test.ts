// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { privacyExtension as registered } from 'zephyrex/extensions/privacy';
import { privacyExtension } from './extension';
import { LegalHolds } from './LegalHolds';

describe('privacyExtension', () => {
  it('is the registered privacy extension, with legal holds as a superadmin-only tab', () => {
    expect(privacyExtension).toMatchObject({ name: registered.name, serverExtension: 'privacy' });
    expect(privacyExtension.managementTabs).toEqual([
      { id: 'legal-holds', label: 'Legal holds', component: LegalHolds, requireRole: 'superadmin', priority: 85 },
    ]);
  });
});
