// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Category 2: Middleware is NOT the final authorization boundary.
 *
 * Security invariant: Every data-mutating endpoint (axios.post/put/patch/delete)
 * must include an Authorization header from the current session, not rely on
 * middleware having already verified the user.
 *
 * This test scans all client-side API calls and verifies they include auth headers.
 */
import { describe, expect, it } from 'vitest';
import { applicationSources, sourceText } from '../sourceFiles';

const MUTATION_METHODS = ['axios.post', 'axios.put', 'axios.patch', 'axios.delete'];
/** How many lines from the call its headers are looked for in. */
const HEADERS_WINDOW = 20;

/** The mutation calls in `file` with no Authorization header in the lines that follow them. */
function unauthorizedMutations(file: string): string[] {
  const lines = sourceText(file).split('\n');
  return [...lines.entries()].flatMap(([i, line]) => {
    const methods = MUTATION_METHODS.filter((method) => line.includes(method));
    if (methods.length === 0) {
      return [];
    }
    const context = lines.slice(i, i + HEADERS_WINDOW).join('\n');
    const authorized = context.includes('Authorization') || context.includes('authorization');
    return authorized ? [] : methods.map((method) => `${file}:${i + 1} — ${method} without Authorization header`);
  });
}

describe('API calls include authorization', () => {
  const files = applicationSources();

  it('axios mutation calls must include Authorization header', () => {
    const violations = files.flatMap(unauthorizedMutations);

    expect(
      violations,
      [
        'AUTH MISSING: API mutation calls without Authorization header:',
        ...violations,
        'Without per-request auth, these calls rely solely on middleware/cookies.',
        'A middleware bypass would allow unauthenticated mutations.',
      ].join('\n'),
    ).toHaveLength(0);
  });
});
