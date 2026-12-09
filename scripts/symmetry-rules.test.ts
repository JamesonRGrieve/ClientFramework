// SPDX-License-Identifier: AGPL-3.0-or-later
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { isMeasuredSource, runtimeFree, SKIP_DIRS } from '../packages/zephyrex/gates/symmetry-rules.mjs';

describe('coverage-symmetry rules', () => {
  it('counts ordinary sources', () => {
    expect(isMeasuredSource('src/lib/format.ts')).toBe(true);
    expect(isMeasuredSource('src/components/Card.tsx')).toBe(true);
  });

  it('leaves out what has nothing to unit-test', () => {
    for (const path of [
      'src/env.d.ts',
      'src/zephyrex.config.ts',
      'src/Card.test.tsx',
      'src/Card.stories.tsx',
      'src/middleware.ts',
    ]) {
      expect(isMeasuredSource(path), path).toBe(false);
    }
  });

  it('never walks test setup, story fixtures, the app router or generated code', () => {
    for (const dir of ['__tests__', 'stories', 'app', '__generated__', 'node_modules', 'dist']) {
      expect(SKIP_DIRS.has(dir), dir).toBe(true);
    }
    expect(SKIP_DIRS.has('lib')).toBe(false);
  });
});

describe('runtimeFree: a source with nothing of its own to run', () => {
  const BARREL = [
    "'use client';",
    '// SPDX-License-Identifier: AGPL-3.0-or-later',
    "export * from './useApi';",
    "export { useHealth as health, default } from './useHealth';",
    "export type { Health } from './useHealth';",
    "import { useAdmin } from './useAdmin';",
    'export { useAdmin };',
  ].join('\n');
  const TYPES = [
    '// SPDX-License-Identifier: AGPL-3.0-or-later',
    "import type { ReactNode } from 'react';",
    "import { type ZodType } from 'zod';",
    'export type HttpMethod = "GET" | "POST";',
    'export interface Slot { node: ReactNode; schema: ZodType }',
    'declare global { interface Window { zephyrex?: Slot } }',
    'declare const BUILD_ID: string;',
    "export type { Slot as PageSlot };",
  ].join('\n');

  it('reads a barrel, re-exports and imports only', () => {
    expect(runtimeFree(ts, 'src/hooks/index.ts', BARREL)).toBe('barrel');
  });

  it('reads a file of types, interfaces, type imports and ambient declarations', () => {
    expect(runtimeFree(ts, 'src/lib/types.ts', TYPES)).toBe('type-only');
  });

  it('still counts a barrel or a types file with one runtime line', () => {
    for (const line of [
      'export const LIMIT = 10;',
      'export function noop() {}',
      'export class Store {}',
      'export enum Mode { A }',
      "console.log('loaded');",
      "import './styles.css';",
      'export default {};',
    ]) {
      expect(runtimeFree(ts, 'src/hooks/index.ts', `${BARREL}\n${line}`), line).toBeNull();
      expect(runtimeFree(ts, 'src/lib/types.ts', `${TYPES}\n${line}`), line).toBeNull();
    }
  });

  it('parses .tsx and does not take a string past the prologue for a directive', () => {
    expect(runtimeFree(ts, 'src/ui/index.tsx', "export { Card } from './Card';")).toBe('barrel');
    expect(runtimeFree(ts, 'src/ui/index.tsx', "export { Card } from './Card';\n'use client';")).toBeNull();
    expect(runtimeFree(ts, 'src/ui/Card.tsx', 'export const Card = () => <div />;')).toBeNull();
  });
});
