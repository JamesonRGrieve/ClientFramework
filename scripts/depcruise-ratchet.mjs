#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * dependency-cruiser ratchet: violations over every source root, tallied by rule, against
 * .depcruise-baseline. No rule's count may rise; one that reaches 0 turns strict. A rule the
 * baseline has never seen is recorded rather than failed.
 */
import { categoryRatchet, parseJson, runTool } from '../packages/zephyrex/gates/ratchet.mjs';
import { SOURCE_ROOTS } from './source-roots.mjs';

const report = parseJson(
  'depcruise',
  runTool(`./node_modules/.bin/depcruise --config .dependency-cruiser.cjs --output-type json ${SOURCE_ROOTS.join(' ')}`, {
    stderr: false,
  }),
);
const byRule = {};
const tally = (rules) => {
  for (const rule of rules ?? []) {
    if (rule?.name) {
      byRule[rule.name] = (byRule[rule.name] ?? 0) + 1;
    }
  }
};
for (const module of report.modules ?? []) {
  tally(module.rules);
  for (const dependency of module.dependencies ?? []) {
    tally(dependency.rules);
  }
}
categoryRatchet({
  name: 'depcruise',
  baseline: '.depcruise-baseline',
  counts: Object.fromEntries(Object.keys(byRule).sort().map((rule) => [rule, byRule[rule]])),
  countsKey: 'byRule',
  totalKey: 'totalViolations',
  newCategoriesPass: true,
  script: 'deps:ratchet',
});
