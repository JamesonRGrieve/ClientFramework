// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The cases both editions of the echo guard are held to, so the server's (zephyrex.extensions.ai.Echo) and this one
 * can't drift. echo_cases.json is server-framework's own, copied byte for byte from its main at 8ca421cb
 * (src/zephyrex/extensions/ai/echo_cases.json); the hash below pins that copy. When the server's cases change, copy the
 * file again and update the hash, and this suite says whether the client still agrees.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { echoes, echoRatio } from './echo';

/** server-framework 8ca421cb, src/zephyrex/extensions/ai/echo_cases.json. */
const SERVER_SHA256 = '22af62af7d87c0f3d70c43e0a835772cfa3d075b634fd463fe6855eacfd9d5c2';
const CASE_COUNT = 16;
const PLACES = 4;

interface EchoCase {
  name: string;
  text: string;
  sources: string[];
  ratio: number;
  echoes: boolean;
}

// From wherever Vitest runs (as baseStyles.test reads the stylesheet).
const raw = existsSync('src/lib/text/echo_cases.json')
  ? readFileSync('src/lib/text/echo_cases.json')
  : readFileSync('packages/zephyrex/src/lib/text/echo_cases.json');
const file = JSON.parse(raw.toString('utf8')) as { overlap: number; cases: EchoCase[] };

describe("the echo guard, held to the server's cases", () => {
  it("reads the server's own file, unchanged", () => {
    expect(createHash('sha256').update(raw).digest('hex')).toBe(SERVER_SHA256);
    expect(file.cases).toHaveLength(CASE_COUNT);
  });

  it.each(file.cases)('$name', ({ text, sources, ratio, echoes: expected }) => {
    const highest = Math.max(0, ...sources.map((source) => echoRatio(text, source)));
    expect(highest).toBeCloseTo(ratio, PLACES);
    expect(echoes(text, sources, file.overlap)).toBe(expected);
  });
});
