#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Biome diagnostics ratchet: `biome lint` errors plus warnings over every source root against
 * .biome-baseline (a plain number), which may not rise. `--update` rewrites the baseline.
 */
import { ratchet, runJsonReport } from './ratchet.mjs';
import { SOURCE_ROOTS } from './source-roots.mjs';

const { summary = {} } = runJsonReport('biome', `./node_modules/.bin/biome lint ${SOURCE_ROOTS.join(' ')} --reporter=json > {out}`);
ratchet({
  name: 'biome',
  baseline: '.biome-baseline',
  current: (summary.errors ?? 0) + (summary.warnings ?? 0),
  what: 'biome diagnostics',
});
