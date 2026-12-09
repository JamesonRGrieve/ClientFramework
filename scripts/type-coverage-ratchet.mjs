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
 *
 * type-coverage counts every file of the program outside node_modules, declarations included. A
 * package reads the other packages (zephyrex above all) from their compiled dist/ through the
 * workspace links, whose real paths are packages/<name>/dist: counted, each package would add
 * zephyrex's declarations again, and the sum would move with whatever dist/ was last compiled
 * (2026-12-05: 257880 covered with them, against 116600 from the one-program count). For the same
 * reason vitest.setup.ts, which every package's tsconfig includes, counts only in the template's
 * program, not once per package (2026-12-06: 167643 of 168586 with both ignored).
 */
import { globSync } from 'node:fs';
import {
  fail,
  jobsFromEnv,
  ratchet,
  requireFreshWorkspaceDists,
  runPool,
  runToolAsync,
} from '../packages/zephyrex/gates/ratchet.mjs';

const NAME = 'type-coverage';
requireFreshWorkspaceDists(NAME);

const programs = [
  ...globSync('packages/*/tsconfig.json')
    .sort()
    .map((tsconfig) => `${tsconfig} --ignore-files "packages/*/dist/**" --ignore-files vitest.setup.ts`),
  'tsconfig.template.json --ignore-files "packages/**"',
];

// TYPE_COVERAGE_JOBS programs at a time (default 2): each is one thread, and zephyrex's, the largest,
// stays under 3 GB (zc-pool1, 2026-12-08: 165 s at 1763 MB, against 277 s one at a time). --detail
// lists every untyped position (without it type-coverage prints only the
// totals). The output runs to megabytes: the core's 256 MiB buffer holds it, and it reaches the
// log only through a failure's list.
const measured = await runPool(programs, jobsFromEnv(NAME, 'TYPE_COVERAGE_JOBS', 2), async (program) => {
  const printed = await runToolAsync(`./node_modules/.bin/type-coverage --strict --detail -p ${program}`, { stderr: false });
  const match = /\((\d+)\s*\/\s*(\d+)\)\s+[\d.]+%/.exec(printed);
  if (match === null) {
    fail(NAME, [`could not parse type-coverage output for ${program}:`, printed], 2);
  }
  // Each position typed `any`, as type-coverage prints it: `path:line:column: name`.
  const untyped = printed.split('\n').filter((line) => /^\S.*:\d+:\d+: /.test(line));
  return { tsconfig: program.split(' ')[0], covered: Number(match[1]), total: Number(match[2]), untyped };
});
// Each program's own count, so two trees that sum differently can be compared program by program.
for (const { tsconfig, covered, total } of measured) {
  console.log(`[type-coverage-ratchet] ${tsconfig}: ${covered} / ${total}`);
}
const coveredSum = measured.reduce((sum, program) => sum + program.covered, 0);
const totalSum = measured.reduce((sum, program) => sum + program.total, 0);
const untypedAll = measured.flatMap((program) => program.untyped);
ratchet({
  name: NAME,
  baseline: '.type-coverage-baseline',
  current: { covered: coveredSum, total: totalSum, percent: Math.floor((coveredSum / totalSum) * 10_000) / 100 },
  keys: ['covered'],
  higherIsBetter: true,
  ceiling: (current) => current.covered === current.total,
  what: 'typed positions',
  findings: { covered: untypedAll },
});
