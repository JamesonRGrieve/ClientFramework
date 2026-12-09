// SPDX-License-Identifier: AGPL-3.0-or-later
// The audit gate's two readings, on fixed text: the report's gated advisories and the ignores with no reason.
// The audit itself needs the registry, so it is proved on the runner, not here.
import { describe, expect, it } from 'vitest';
import { gatedAdvisories, unexplainedIgnores } from './audit-gate.mjs';

const advisory = (severity: string, id: string): object => ({
  severity,
  github_advisory_id: id,
  module_name: 'left-pad',
  vulnerable_versions: '<1.3.1',
  patched_versions: '>=1.3.1',
  title: 'Prototype pollution',
});
const report = (...advisories: object[]): string =>
  JSON.stringify({ advisories: Object.fromEntries(advisories.map((entry, index) => [String(index), entry])), metadata: {} });

describe('gatedAdvisories', () => {
  it('lists high and critical advisories, and only those', () => {
    const mixed = report(advisory('moderate', 'GHSA-m'), advisory('critical', 'GHSA-c'), advisory('high', 'GHSA-h'));
    const critical = 'critical GHSA-c left-pad <1.3.1 (patched >=1.3.1): Prototype pollution';
    const high = 'high GHSA-h left-pad <1.3.1 (patched >=1.3.1): Prototype pollution';
    expect(gatedAdvisories(mixed)).toEqual([critical, high]);
  });

  it('passes a clean report', () => {
    expect(gatedAdvisories(report())).toEqual([]);
    expect(gatedAdvisories(report(advisory('low', 'GHSA-l')))).toEqual([]);
  });

  it('reads a refusal or an endpoint error as no report, never as a clean one', () => {
    expect(gatedAdvisories('')).toBeNull();
    expect(gatedAdvisories('ERR_PNPM_AUDIT_BAD_RESPONSE  The audit endpoint responded with 503')).toBeNull();
    expect(gatedAdvisories(JSON.stringify({ error: { code: 'ERR_PNPM_BAD_PM_VERSION' } }))).toBeNull();
  });
});

describe('unexplainedIgnores', () => {
  const workspace = (ignores: string): string =>
    `packages:\n  - 'packages/*'\n\nauditConfig:\n${ignores}\noverrides:\n  - GHSA-not-an-ignore\n`;

  it('passes entries that each carry a reason, and an empty list', () => {
    const reasoned = '  ignoreGhsas:\n    - GHSA-aaaa-bbbb-cccc # dev-only, never shipped (reviewed in zc14)\n';
    expect(unexplainedIgnores(workspace(reasoned))).toEqual([]);
    expect(unexplainedIgnores(workspace('  ignoreGhsas: []'))).toEqual([]);
    expect(unexplainedIgnores('packages:\n  - x\n')).toEqual([]);
  });

  it('names each entry with no reason, by line, and a one-line list', () => {
    const reasoned = '    - GHSA-aaaa-bbbb-cccc # reviewed\n';
    const bare = '    - GHSA-dddd-eeee-ffff\n';
    const empty = '    - GHSA-1111-2222-3333 #\n';
    const mixed = `  ignoreGhsas:\n${reasoned}${bare}${empty}`;
    expect(unexplainedIgnores(workspace(mixed))).toEqual(['7: GHSA-dddd-eeee-ffff', '8: GHSA-1111-2222-3333']);
    const flow = workspace('  ignoreGhsas: [GHSA-aaaa-bbbb-cccc]');
    const flowMissing = '5: [GHSA-aaaa-bbbb-cccc] (one entry per line, each with its reason)';
    expect(unexplainedIgnores(flow)).toEqual([flowMissing]);
  });
});
