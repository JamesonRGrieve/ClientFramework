// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { TUNING_PATH, tuningJobPagePath } from './routes';

describe('tuning routes', () => {
  it('puts each job under the tuning page, its id escaped', () => {
    expect(TUNING_PATH).toBe('/tuning');
    expect(tuningJobPagePath('j 1/2')).toBe('/tuning/j%201%2F2');
  });
});
