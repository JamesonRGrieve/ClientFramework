#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Stylelint warning ratchet: warnings over the stylesheets in every source root against
 * .css-baseline (a plain number), which may not rise; any error fails. `--update` rewrites it.
 */
import { fail, finding, ratchet, runJsonReport } from '../packages/zephyrex/gates/ratchet.mjs';
import { SOURCE_ROOTS } from './source-roots.mjs';

const globs = SOURCE_ROOTS.map((root) => `"${root}/**/*.{css,scss,sass}"`).join(' ');
const results = runJsonReport(
  'css',
  `./node_modules/.bin/stylelint ${globs} --formatter json --allow-empty-input --output-file {out}`,
);
const warnings = results.flatMap((file) =>
  (file.warnings ?? []).map((warning) => ({
    severity: warning.severity,
    line: finding(file.source, warning.line, warning.text ?? warning.rule),
  })),
);
const errors = warnings.filter((warning) => warning.severity === 'error').map((warning) => warning.line);
if (errors.length > 0) {
  fail('css', [
    `FAIL: stylelint reported ${errors.length} error(s). Errors are not allowed.`,
    ...errors.map((line) => `  ${line}`),
  ]);
}
ratchet({
  name: 'css',
  baseline: '.css-baseline',
  current: warnings.length,
  what: 'stylelint warnings',
  findings: warnings.map((warning) => warning.line),
});
