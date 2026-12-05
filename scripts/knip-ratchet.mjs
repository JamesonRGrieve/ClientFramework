#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * knip ratchet: knip's issues tallied by category against .knip-baseline. No category may rise;
 * one that reaches 0 turns strict, and from then on any issue of that kind fails, `--update` or not.
 */
import { categoryRatchet, parseJson, runTool } from '../packages/zephyrex/gates/ratchet.mjs';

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

const report = parseJson('knip', runTool('./node_modules/.bin/knip --reporter json', { stderr: false }));
const issues = Array.isArray(report?.issues) ? report.issues : [];
const counts = Object.fromEntries(
  CATEGORIES.map((category) => [
    category,
    issues.reduce((sum, item) => sum + (Array.isArray(item[category]) ? item[category].length : 0), 0),
  ]),
);
categoryRatchet({ name: 'knip', baseline: '.knip-baseline', counts, countsKey: 'counts', totalKey: 'total' });
