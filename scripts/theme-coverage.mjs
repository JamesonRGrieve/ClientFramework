#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Count hard-coded design tokens that should live in Tailwind v4 `@theme`.
 *
 *  - `colors`:  hex literals (#abc / #aabbcc / #aabbccdd) and rgb()/rgba()/hsl()/hsla()
 *    appearing in CSS files outside the `@theme` block. (Tokens defined inside
 *    `@theme` are the destination, not a violation.)
 *  - `spacing`: numeric CSS literals with px/rem/em units in non-token positions
 *    inside CSS files (excluding 0, 1px borders, and inside `@theme`).
 *
 * A custom-property definition (`--radius: 0.5rem`) is a token wherever it stands: in `@theme`,
 * `:root`, or a theme or density selector. A literal in a property use (`padding: 0.5rem`, or a
 * `var(--gap, 8px)` fallback) still counts.
 *
 * Scans the same CSS sources as animation-coverage.mjs.
 * Output: writes `.theme-coverage.json`; prints `colors=<n> spacing=<m>`.
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCE_ROOTS } from './source-roots.mjs';

const EXCLUDED_DIRS = new Set([
  'node_modules',
  '.next',
  'dist',
  'storybook-static',
  'coverage',
  'appwrapper',
  'auth',
  'dynamic-form',
  'zod2gql',
]);

function walk(dir, out = []) {
  if (!existsSync(dir)) {
    return out;
  }
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) {
        continue;
      }
      walk(join(dir, entry.name), out);
    } else if (entry.isFile()) {
      const name = entry.name;
      if (name.endsWith('.css') || name.endsWith('.scss')) {
        out.push(join(dir, entry.name));
      }
    }
  }
  return out;
}

// Strip @theme { ... } blocks (token definitions are the destination, not a violation).
function stripThemeBlocks(text) {
  return text.replace(/@theme[^{]*{[\s\S]*?\n}/g, '');
}

// Strip CSS comments to avoid false positives in docs.
function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

// Strip custom-property definitions (`--name: value;`) wherever they stand: a token's own value.
// The name must open a declaration (after `{`, `;` or whitespace), so `var(--gap, 8px)` stays.
function stripCustomProperties(text) {
  return text.replace(/(^|[{;\s])--[\w-]+\s*:[^;{}]*/g, '$1');
}

const COLOR_RE = /#[\da-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\s*\(/g;
// Match spacing literals: <number><unit>, excluding 0 and 1px commonly-used border.
const SPACING_RE = /(?<![\w-])(?!0(?:px|rem|em|\b))(\d+\.\d+|\d+)(px|rem|em)\b/g;

/**
 * The hard-coded colour and spacing literals in one stylesheet's text.
 * @param {string} raw
 * @returns {{ colors: number, spacing: number }}
 */
export function countLiterals(raw) {
  const text = stripCustomProperties(stripComments(stripThemeBlocks(raw)));
  const colors = (text.match(COLOR_RE) ?? []).length;
  let spacing = 0;
  for (const m of text.matchAll(SPACING_RE)) {
    const n = parseFloat(m[1]);
    const unit = m[2];
    if (unit === 'px' && n === 1) {
      continue;
    } // 1px borders are conventional
    if (n === 0) {
      continue;
    }
    spacing++;
  }
  return { colors, spacing };
}

function main() {
  const SCAN_DIRS = [...SOURCE_ROOTS, 'app'].filter((d) => existsSync(d));
  const sources = [];
  for (const d of SCAN_DIRS) {
    walk(d, sources);
  }
  sources.sort();

  let colors = 0;
  let spacing = 0;
  const perFile = {};
  for (const path of sources) {
    const { colors: c, spacing: s } = countLiterals(readFileSync(path, 'utf8'));
    colors += c;
    spacing += s;
    if (c || s) {
      perFile[relative(process.cwd(), path)] = { colors: c, spacing: s };
    }
  }

  const report = {
    generatedAt: new Date().toISOString(),
    sources: sources.map((p) => relative(process.cwd(), p)),
    colors,
    spacing,
    perFile,
  };

  writeFileSync('.theme-coverage.json', `${JSON.stringify(report, null, 2)}\n`);
  console.log(`colors=${colors} spacing=${spacing}`);
}

// Run as a script; imported (by its test), only countLiterals is wanted.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
