#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Dependency advisory gate: `pnpm audit --prod` against the registry's advisory endpoint, failing on any
 * high or critical advisory in what the package ships. Hard gate, no baseline; it reads only the lockfile
 * and needs no install, but it needs the network, so `pnpm check` (which runs offline) leaves it out and
 * the dependency gate runs it first.
 *
 * An advisory that is reviewed and accepted goes in pnpm-workspace.yaml, one per line, each with its reason
 * and the set it was reviewed in as a comment, and pnpm leaves it out of the report:
 *
 *   auditConfig:
 *     ignoreGhsas:
 *       - GHSA-xxxx-xxxx-xxxx # why it can't reach us (reviewed in zc14)
 *
 * Exit status: 0 nothing to fix; 1 a high or critical advisory, or an ignore with no reason; 2 the audit
 * could not be read (endpoint down, pnpm refused). AUDIT_WARN_ONLY=1, for main's gate, turns a 2 into a
 * warning; findings fail everywhere.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** The severities that fail the gate. */
export const GATED = new Set(['high', 'critical']);

/**
 * The gated advisories in a `pnpm audit --json` report, one line each, or null when the text is not an
 * audit report (a refusal or an endpoint error printed in its place).
 *
 * @param {string} text  what `pnpm audit --json` printed on stdout
 * @returns {string[] | null}
 */
export function gatedAdvisories(text) {
  let report;
  try {
    report = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof report !== 'object' || report === null || typeof report.advisories !== 'object' || report.advisories === null) {
    return null;
  }
  return Object.values(report.advisories)
    .filter((advisory) => GATED.has(advisory?.severity))
    .map(
      (advisory) =>
        `${advisory.severity} ${advisory.github_advisory_id ?? advisory.id} ${advisory.module_name} ${advisory.vulnerable_versions}` +
        ` (patched ${advisory.patched_versions}): ${advisory.title ?? ''}`,
    )
    .sort();
}

/**
 * The entries of pnpm-workspace.yaml's auditConfig.ignoreGhsas that carry no reason comment, each as
 * `line: entry`. Read line by line, as lockfile-validate reads the lockfile: no YAML parser.
 *
 * @param {string} yaml  pnpm-workspace.yaml's text
 * @returns {string[]}
 */
export function unexplainedIgnores(yaml) {
  const missing = [];
  let section = '';
  let listIndent = -1;
  yaml.split('\n').forEach((raw, index) => {
    const indent = raw.length - raw.trimStart().length;
    const text = raw.trim();
    if (text === '' || text.startsWith('#')) {
      return;
    }
    if (indent === 0) {
      section = text.split(':')[0] ?? '';
      listIndent = -1;
      return;
    }
    if (section !== 'auditConfig') {
      return;
    }
    if (text.startsWith('ignoreGhsas:')) {
      // A flow list (`[a, b]`) has no room for a reason per entry; only an empty one passes.
      const inline = text.slice('ignoreGhsas:'.length).split('#')[0]?.trim() ?? '';
      if (inline !== '' && inline !== '[]') {
        missing.push(`${index + 1}: ${inline} (one entry per line, each with its reason)`);
      }
      listIndent = indent;
      return;
    }
    if (listIndent >= 0 && indent > listIndent && text.startsWith('- ')) {
      const [entry = '', reason = ''] = text.slice(2).split('#', 2);
      if (reason.trim() === '') {
        missing.push(`${index + 1}: ${entry.trim()}`);
      }
      return;
    }
    if (indent <= listIndent) {
      listIndent = -1;
    }
  });
  return missing;
}

/**
 * Print a heading, then each line indented under it.
 *
 * @param {string} heading
 * @param {string[]} lines
 */
function printBlock(heading, lines) {
  console.error(heading);
  for (const line of lines) {
    console.error(`  ${line}`);
  }
}

/**
 * Report an audit that gave no report, and return the exit status: 1 when an ignore lacks its reason,
 * else 0 under AUDIT_WARN_ONLY=1 and 2 without it.
 *
 * @param {import('node:child_process').SpawnSyncReturns<string>} audit
 * @param {boolean} hasUnexplained
 * @returns {number}
 */
function reportUnreadable(audit, hasUnexplained) {
  const why = (audit.error?.message ?? `${audit.stderr}${audit.stdout}`).trim().split('\n').slice(0, 5);
  const warnOnly = process.env.AUDIT_WARN_ONLY === '1';
  printBlock(
    `[audit-gate] ${warnOnly ? 'WARN' : 'FAIL'}: pnpm audit gave no report (exit ${audit.status ?? audit.signal}):`,
    why,
  );
  if (hasUnexplained) {
    return 1;
  }
  return warnOnly ? 0 : 2;
}

function main() {
  const workspace = resolve(process.cwd(), 'pnpm-workspace.yaml');
  const unexplained = existsSync(workspace) ? unexplainedIgnores(readFileSync(workspace, 'utf8')) : [];
  const audit = spawnSync('pnpm', ['audit', '--prod', '--json'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const gated = audit.error === undefined ? gatedAdvisories(audit.stdout) : null;
  if (unexplained.length > 0) {
    printBlock(
      '[audit-gate] FAIL: every auditConfig.ignoreGhsas entry needs a reason comment:',
      unexplained.map((line) => `pnpm-workspace.yaml:${line}`),
    );
  }
  if (gated === null) {
    process.exit(reportUnreadable(audit, unexplained.length > 0));
  }
  if (gated.length > 0) {
    printBlock(`[audit-gate] FAIL: ${gated.length} high or critical advisory(s) in production dependencies:`, [
      ...gated,
      'Upgrade or override the package; accept one only in auditConfig.ignoreGhsas, with its reason.',
    ]);
  }
  if (gated.length > 0 || unexplained.length > 0) {
    process.exit(1);
  }
  console.log('[audit-gate] OK: no high or critical advisory in production dependencies.');
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
