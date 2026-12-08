// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/privacy', () => {
  it('publishes the legal holds tab, its reads and writes, and the extension that mounts it', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'LEGAL_HOLD_ENDPOINT',
        'LegalHoldSchema',
        'LegalHolds',
        'MAX_REASON',
        'STALE_HOLD',
        'legalHoldPath',
        'placeLegalHold',
        'privacyExtension',
        'releaseLegalHold',
        'useLegalHold',
      ].sort(),
    );
  });
});
