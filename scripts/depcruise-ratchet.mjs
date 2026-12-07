#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * dependency-cruiser ratchet: violations over every source root, tallied by rule, against
 * .depcruise-baseline. No rule's count may rise; one that reaches 0 turns strict. A rule the
 * baseline has never seen is recorded rather than failed. A failure lists each violation of the
 * regressed rules as `module: dependency`.
 */
import { categoryRatchet, finding, parseJson, runTool } from '../packages/zephyrex/gates/ratchet.mjs';
import { SOURCE_ROOTS } from './source-roots.mjs';

const report = parseJson(
  'depcruise',
  runTool(`./node_modules/.bin/depcruise --config .dependency-cruiser.cjs --output-type json ${SOURCE_ROOTS.join(' ')}`, {
    stderr: false,
  }),
);
const byRule = {};
const record = (rules, source, what) => {
  for (const rule of rules ?? []) {
    if (rule?.name) {
      (byRule[rule.name] ??= []).push(finding(source, undefined, what));
    }
  }
};
for (const module of report.modules ?? []) {
  record(module.rules, module.source, 'the module itself');
  for (const dependency of module.dependencies ?? []) {
    record(dependency.rules, module.source, `imports ${dependency.resolved ?? dependency.module}`);
  }
}
const rules = Object.keys(byRule).sort();
categoryRatchet({
  name: 'depcruise',
  baseline: '.depcruise-baseline',
  counts: Object.fromEntries(rules.map((rule) => [rule, byRule[rule].length])),
  countsKey: 'byRule',
  totalKey: 'totalViolations',
  newCategoriesPass: true,
  script: 'deps:ratchet',
  findings: byRule,
});
