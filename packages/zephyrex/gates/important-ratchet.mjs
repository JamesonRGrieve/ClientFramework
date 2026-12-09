#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * !important ratchet. Counts `!important` occurrences in stylesheets and
 * inline `style=` attributes in every source root. Each one is a cascade workaround
 * that prevents a downstream consumer from overriding the framework cleanly.
 *
 * Baseline file: .important-baseline (plain number).
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ratchet } from './ratchet.mjs';
import { SOURCE_ROOTS } from './source-roots.mjs';

const COVERAGE = resolve(process.cwd(), '.important-coverage.json');

const ROOTS = SOURCE_ROOTS;
const STYLE_EXTS = new Set(['.css', '.scss', '.sass', '.less']);
const CODE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const SKIP_DIRS = new Set([
  'node_modules',
  '.next',
  'dist',
  'storybook-static',
  'auth',
  'appwrapper',
  'dynamic-form',
  'zod2gql',
]);

function walk(dir, out) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (name.startsWith('.')) {
      continue;
    }
    if (SKIP_DIRS.has(name)) {
      continue;
    }
    const p = join(dir, name);
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      walk(p, out);
    } else {
      out.push(p);
    }
  }
}

const allFiles = [];
for (const r of ROOTS) {
  walk(r, allFiles);
}

const perFile = {};
let total = 0;

for (const path of allFiles) {
  const ext = path.slice(path.lastIndexOf('.'));
  let count = 0;
  if (STYLE_EXTS.has(ext)) {
    const text = readFileSync(path, 'utf8');
    count = (text.match(/!important/g) ?? []).length;
  } else if (CODE_EXTS.has(ext)) {
    const text = readFileSync(path, 'utf8');
    // Look for !important inside string-ish style= attributes
    const styleAttrs = text.match(/style\s*=\s*(["'`{])[\s\S]*?\1/g) ?? [];
    for (const block of styleAttrs) {
      count += (block.match(/!important/g) ?? []).length;
    }
  } else {
    continue;
  }
  if (count > 0) {
    perFile[path] = count;
  }
  total += count;
}

writeFileSync(
  COVERAGE,
  `${JSON.stringify({ generatedAt: new Date().toISOString(), perFile, totalImportant: total }, null, 2)}\n`,
);

ratchet({
  name: 'important',
  baseline: '.important-baseline',
  current: total,
  what: '!important count',
  findings: Object.entries(perFile).map(([file, count]) => `${file}: ${count} !important`),
  advice: 'Each !important is a cascade workaround. Prefer specificity, source order, or refactoring the rule.',
});
