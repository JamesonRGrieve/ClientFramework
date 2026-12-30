// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { GATHERINGS_PATH } from './routes';

describe('gatherings routes', () => {
  it('mounts the gatherings at /gatherings', () => {
    expect(GATHERINGS_PATH).toBe('/gatherings');
  });
});
