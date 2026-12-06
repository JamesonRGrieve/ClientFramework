#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Biome diagnostics ratchet: `biome lint` errors plus warnings over every source root against
 * .biome-baseline (a plain number), which may not rise. `--update` rewrites the baseline.
 */
import { finding, ratchet, runJsonReport } from './ratchet.mjs';
import { SOURCE_ROOTS } from './source-roots.mjs';

const { summary = {}, diagnostics = [] } = runJsonReport(
  'biome',
  `./node_modules/.bin/biome lint ${SOURCE_ROOTS.join(' ')} --max-diagnostics=none --reporter=json > {out}`,
);
// Biome lists 20 diagnostics unless told otherwise; the summary counts all of them. It gives a
// diagnostic's place as a byte span, so a finding names the file and the rule.
const findings = diagnostics
  .filter((diagnostic) => diagnostic.severity === 'error' || diagnostic.severity === 'warning')
  .map((diagnostic) =>
    finding(
      diagnostic.location?.path?.file ?? diagnostic.location?.path,
      undefined,
      `${diagnostic.category ?? 'biome'}: ${diagnostic.description ?? ''}`,
    ),
  );
ratchet({
  name: 'biome',
  baseline: '.biome-baseline',
  current: (summary.errors ?? 0) + (summary.warnings ?? 0),
  what: 'biome diagnostics',
  findings,
});
