#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * type-coverage ratchet: the source positions whose type is not `any` under `--strict`, against
 * .type-coverage-baseline (`{ covered, total, percent, strict }`). covered may not drop; at 100%
 * the ratchet graduates to strict, and from then on any `any` fails it, `--update` or not.
 *
 * Measured once per package (its tsconfig.json) and once for the template and tooling
 * (tsconfig.template.json, package files ignored, as the template's `@/` reaches into zephyrex),
 * and summed. One program over the whole workspace peaked at 18.1 GB resident (2026-10-06); a
 * package's own program stays under 3 GB (zephyrex: 16.7 s, 2026-12-05).
 */
import { globSync } from 'node:fs';
import { fail, ratchet, runTool } from '../packages/zephyrex/gates/ratchet.mjs';

const programs = [
  ...globSync('packages/*/tsconfig.json').sort(),
  'tsconfig.template.json --ignore-files "packages/**"',
];

let covered = 0;
let total = 0;
for (const program of programs) {
  const printed = runTool(`./node_modules/.bin/type-coverage --strict --no-detail -p ${program}`, {
    stderr: false,
    maxBuffer: 16 * 1024 * 1024,
  });
  const match = /\((\d+)\s*\/\s*(\d+)\)\s+[\d.]+%/.exec(printed);
  if (match === null) {
    fail('type-coverage', [`could not parse type-coverage output for ${program}:`, printed], 2);
  }
  covered += Number(match[1]);
  total += Number(match[2]);
}
ratchet({
  name: 'type-coverage',
  baseline: '.type-coverage-baseline',
  current: { covered, total, percent: Math.floor((covered / total) * 10_000) / 100 },
  keys: ['covered'],
  higherIsBetter: true,
  ceiling: (current) => current.covered === current.total,
  what: 'typed positions',
});
