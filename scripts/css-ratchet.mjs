#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Stylelint warning ratchet: warnings over the stylesheets in every source root against
 * .css-baseline (a plain number), which may not rise; any error fails. `--update` rewrites it.
 */
import { fail, ratchet, runJsonReport } from '../packages/zephyrex/gates/ratchet.mjs';
import { SOURCE_ROOTS } from './source-roots.mjs';

const globs = SOURCE_ROOTS.map((root) => `"${root}/**/*.{css,scss,sass}"`).join(' ');
const results = runJsonReport('css', `./node_modules/.bin/stylelint ${globs} --formatter json --allow-empty-input --output-file {out}`);
const findings = results.flatMap((file) => file.warnings ?? []);
const errors = findings.filter((finding) => finding.severity === 'error').length;
if (errors > 0) {
  fail('css', `FAIL: stylelint reported ${errors} error(s). Errors are not allowed.`);
}
ratchet({ name: 'css', baseline: '.css-baseline', current: findings.length, what: 'stylelint warnings' });
