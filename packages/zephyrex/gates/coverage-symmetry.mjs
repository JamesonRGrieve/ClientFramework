#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Coverage symmetry: walks every source root (the app's src and each package's) and reports component sources without a
 * matching *.stories.* file, and source files without a matching *.test.*
 * file. Output is a JSON object written to .symmetry-coverage.json and
 * a summary printed to stdout.
 *
 * "Component" sources are *.tsx files (excluding stories, tests, app/).
 * Every *.ts or *.tsx source file (excluding stories, tests, type
 * declarations, config, and the dirs symmetry-rules.mjs skips) should
 * eventually have a *.test.* neighbor. A source with nothing of its own to run (a barrel that only
 * re-exports, or a file of types only, read from its syntax by runtimeFree) needs no test; it is
 * listed under sourcesExempt instead. The parse uses the app's own typescript; without one, nothing
 * is exempt.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, relative, resolve } from 'node:path';
import { SOURCE_ROOTS } from './source-roots.mjs';
import { isMeasuredSource, runtimeFree, SKIP_DIRS, SOURCE_RE, STORY_RE, TEST_RE } from './symmetry-rules.mjs';

const OUT = resolve(process.cwd(), '.symmetry-coverage.json');

function loadTypeScript() {
  try {
    return createRequire(resolve(process.cwd(), 'package.json'))('typescript');
  } catch {
    console.log('[symmetry] typescript is not installed here: no source is exempt as a barrel or types only');
    return null;
  }
}
const ts = loadTypeScript();

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (SKIP_DIRS.has(entry)) {
        continue;
      }
      walk(p, acc);
    } else {
      acc.push(p);
    }
  }
  return acc;
}

const all = SOURCE_ROOTS.flatMap((root) => walk(resolve(process.cwd(), root)));
const sources = all.filter((p) => isMeasuredSource(p));
const stories = new Set(all.filter((p) => STORY_RE.test(p)).map((p) => p.replace(STORY_RE, '')));
const tests = new Set(all.filter((p) => TEST_RE.test(p)).map((p) => p.replace(TEST_RE, '')));

const componentsMissingStories = [];
const sourcesMissingTests = [];
const sourcesExempt = [];

for (const src of sources) {
  const stem = src.replace(SOURCE_RE, '');
  const ext = extname(src);
  const isComponent = ext === '.tsx';

  if (isComponent && !stories.has(stem)) {
    componentsMissingStories.push(relative(process.cwd(), src));
  }
  if (!tests.has(stem)) {
    const reason = ts === null ? null : runtimeFree(ts, src, readFileSync(src, 'utf8'));
    if (reason === null) {
      sourcesMissingTests.push(relative(process.cwd(), src));
    } else {
      sourcesExempt.push(`${relative(process.cwd(), src)} (${reason})`);
    }
  }
}

const report = {
  componentsTotal: sources.filter((p) => extname(p) === '.tsx').length,
  sourcesTotal: sources.length,
  componentsMissingStoriesCount: componentsMissingStories.length,
  sourcesMissingTestsCount: sourcesMissingTests.length,
  sourcesExemptCount: sourcesExempt.length,
  componentsMissingStories: componentsMissingStories.sort(),
  sourcesMissingTests: sourcesMissingTests.sort(),
  sourcesExempt: sourcesExempt.sort(),
};

writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
console.log(
  `[symmetry] components=${report.componentsTotal} missingStories=${report.componentsMissingStoriesCount} sources=${report.sourcesTotal} missingTests=${report.sourcesMissingTestsCount} exempt=${report.sourcesExemptCount}`,
);
console.log(`[symmetry] wrote ${relative(process.cwd(), OUT)}`);
