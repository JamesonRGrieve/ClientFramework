#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * knip ratchet: knip's issues tallied by category against .knip-baseline. No category may rise;
 * one that reaches 0 turns strict, and from then on any issue of that kind fails, `--update` or not.
 * A failure lists each issue of the regressed categories by file, line and name.
 */
import { categoryRatchet, finding, parseJson, runTool } from '../packages/zephyrex/gates/ratchet.mjs';

const CATEGORIES = [
  'files',
  'dependencies',
  'devDependencies',
  'optionalPeerDependencies',
  'unlisted',
  'unresolved',
  'binaries',
  'exports',
  'types',
  'enumMembers',
  'classMembers',
  'duplicates',
  'namespaceMembers',
];

// An issue is `{ name, line }`, except a duplicate, which is the list of names one export has.
const nameOf = (issue) =>
  Array.isArray(issue) ? issue.map(nameOf).join(' = ') : String(issue?.name ?? issue?.symbol ?? JSON.stringify(issue));

const report = parseJson('knip', runTool('./node_modules/.bin/knip --reporter json', { stderr: false }));
const issues = Array.isArray(report?.issues) ? report.issues : [];
const findings = Object.fromEntries(
  CATEGORIES.map((category) => [
    category,
    issues.flatMap((item) =>
      Array.isArray(item[category])
        ? item[category].map((issue) => finding(item.file, Array.isArray(issue) ? undefined : issue?.line, nameOf(issue)))
        : [],
    ),
  ]),
);
categoryRatchet({
  name: 'knip',
  baseline: '.knip-baseline',
  counts: Object.fromEntries(CATEGORIES.map((category) => [category, findings[category].length])),
  countsKey: 'counts',
  totalKey: 'total',
  findings,
});
