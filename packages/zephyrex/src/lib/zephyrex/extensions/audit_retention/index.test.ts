// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { auditRetentionExtension } from './index';

describe('auditRetentionExtension', () => {
  it("pairs with the server's audit_retention extension, and places what it declares", () => {
    expect(entryShape(auditRetentionExtension)).toEqual({
      name: 'audit_retention',
      serverExtension: 'audit_retention',
      displayName: 'Audit Retention',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
