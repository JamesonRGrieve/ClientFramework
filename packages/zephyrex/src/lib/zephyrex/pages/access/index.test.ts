// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as access from './index';

describe('zephyrex/pages/access', () => {
  it('publishes who is kept out of a record, and nothing else', () => {
    expect(Object.keys(access)).toEqual(['AccessDenials']);
  });
});
