// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * What every ratchet shares: running its tool, reading the baseline, comparing, and the
 * check / --update / first-run behaviour. A ratchet script measures, then hands the numbers here.
 *
 * Baseline files keep their shapes: a plain number (`248\n`) for a single count, pretty JSON for
 * several. A count may never move the wrong way; `--update` rewrites the baseline to the current
 * numbers; a missing baseline is initialised. Exit status: 0 held or improved, 1 regressed (or a
 * strict metric broke), 2 the measurement or the baseline could not be read.
 */
import { execSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const UPDATE = process.argv.slice(2).includes('--update');

/** Stops the ratchet: prints each line to stderr, exits with `code`. */
export function fail(name, lines, code = 1) {
  for (const line of [lines].flat()) {
    console.error(`[${name}-ratchet] ${line}`);
  }
  process.exit(code);
}

/**
 * Runs a tool and returns what it printed, whatever its exit status (linters exit non-zero on
 * findings). `stderr: false` keeps only stdout, for tools whose stdout is the report.
 */
export function runTool(command, options) {
  return exec(command, options).printed;
}

/** runTool, with how the tool ended: its exit status, the signal that killed it, whether it was silent. */
function exec(command, { stderr = true, maxBuffer = 256 * 1024 * 1024 } = {}) {
  try {
    const printed = execSync(command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer, shell: '/bin/bash' });
    return { printed, status: 0, signal: null, silent: printed === '' };
  } catch (error) {
    const out = error.stdout?.toString() ?? '';
    const err = error.stderr?.toString() ?? '';
    return { printed: `${out}${stderr ? err : ''}`, status: error.status ?? null, signal: error.signal ?? null, silent: `${out}${err}`.trim() === '' };
  }
}

/**
 * A worker count for a tool's `--concurrency`, from the environment variable `variable`: a number,
 * `auto`, or `off` (`1` means the same: one thread, which is how ESLint spells it). Unset or empty
 * gives `fallback`; anything else fails the ratchet with status 2.
 */
export function concurrencyFromEnv(name, variable, fallback) {
  const value = (process.env[variable] ?? '').trim();
  if (value === '') {
    return fallback;
  }
  if (value === 'off' || value === '1') {
    return 'off';
  }
  if (value === 'auto' || /^[1-9]\d*$/.test(value)) {
    return value;
  }
  return fail(name, [`${variable} must be a worker count, auto or off; got "${value}".`], 2);
}

/**
 * Runs a tool that writes a JSON report to a file (`{out}` in `command` is replaced with a temp
 * path), and parses it. Only the file is trusted: a tool's stdout can carry other diagnostics. A
 * missing or unparsable report means the tool crashed, which fails the ratchet with status 2.
 */
export function runJsonReport(name, command) {
  const out = resolve(tmpdir(), `zephyrex-gates-${name}-${process.pid}.json`);
  const { printed, status, signal, silent } = exec(command.replaceAll('{out}', `"${out}"`));
  if (!existsSync(out)) {
    // Killed outright (SIGKILL, or a shell's 137), or gone without a word: the kernel's OOM killer
    // is the usual cause, and it leaves the tool no chance to say so.
    if (signal !== null || status === 137 || silent) {
      fail(
        name,
        [
          `FAIL: the tool wrote no report and ${silent ? 'printed nothing' : 'was killed'} (exit ${signal ?? status}): it was probably killed for memory (OOM).`,
          'Give it more memory or fewer workers (lint: LINT_CONCURRENCY=off); dmesg, or memory.events in its cgroup, shows an oom_kill.',
          ...(silent ? [] : ['End of its output:', printed.slice(-2000)]),
        ],
        2,
      );
    }
    fail(name, [`FAIL: the tool wrote no report (it crashed). End of its output:`, printed.slice(-2000)], 2);
  }
  const raw = readFileSync(out, 'utf8');
  rmSync(out);
  try {
    // Some reporters print a banner before the JSON: start at its first bracket.
    return JSON.parse(raw.slice(Math.max(0, raw.search(/[[{]/))));
  } catch (error) {
    return fail(name, ['could not parse the tool JSON report:', error.message, raw.slice(0, 1000)], 2);
  }
}

/** Parses JSON printed on stdout, or fails the ratchet with status 2. */
export function parseJson(name, raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return fail(name, ['could not parse the tool JSON output:', raw.slice(0, 500)], 2);
  }
}

/** Counts the `error TSnnnn` diagnostics in tsc output. */
export const tscErrorLines = (output) => output.split('\n').filter((line) => /error TS\d+:/.test(line));

const readBaseline = (name, path) => {
  const raw = readFileSync(path, 'utf8').trim();
  if (/^-?\d+(\.\d+)?$/.test(raw)) {
    return Number(raw);
  }
  try {
    return JSON.parse(raw);
  } catch (error) {
    return fail(name, `cannot parse baseline at ${path}: ${error.message}`, 2);
  }
};

const serialise = (value) => (typeof value === 'number' ? `${value}\n` : `${JSON.stringify(value, null, 2)}\n`);
const show = (value) => (typeof value === 'number' ? String(value) : JSON.stringify(value));

/**
 * The ratchet for one count, or several counted independently.
 *
 * @param {object} spec
 * @param {string} spec.name           short name: messages read `[<name>-ratchet]`, the hint `pnpm <script>:update`
 * @param {string} spec.baseline       baseline file, relative to where the ratchet runs
 * @param {number | Record<string, number | boolean>} spec.current  what was measured; for JSON
 *                                     baselines, every field is written, and `keys` are gated
 * @param {string[]} [spec.keys]       the gated fields of a JSON baseline
 * @param {boolean} [spec.higherIsBetter]  coverage-style metrics that may only rise
 * @param {(current) => boolean} [spec.ceiling]  for graduating metrics: true once the metric is
 *                                     perfect. Then `strict: true` is written, and from then on
 *                                     any step back fails, `--update` or not.
 * @param {string} [spec.script]       the package script, for the hint (default `<name>:ratchet`)
 * @param {string} [spec.advice]       printed under a regression
 * @param {string} [spec.what]         what is counted, for messages (default "count")
 */
export function ratchet({ name, baseline, current, keys, higherIsBetter = false, ceiling, script, advice, what = 'count' }) {
  const path = resolve(process.cwd(), baseline);
  const hint = `pnpm ${script ?? `${name}:ratchet`}:update`;
  const prior = existsSync(path) ? readBaseline(name, path) : undefined;
  const gated = keys ?? [undefined];
  // A field the baseline lacks counts as 0.
  const valueOf = (source, key) => Number((key === undefined ? source : source?.[key]) ?? 0);

  let written = current;
  if (ceiling !== undefined) {
    const atCeiling = ceiling(current);
    if (prior?.strict === true && !atCeiling) {
      fail(name, [`STRICT-MODE VIOLATION: ${what} stepped back from its ceiling: ${show(current)}`]);
    }
    written = { ...current, strict: prior?.strict === true || atCeiling };
  }

  if (UPDATE || prior === undefined) {
    writeFileSync(path, serialise(written), 'utf8');
    console.log(`[${name}-ratchet] baseline ${UPDATE ? 'updated to' : 'file missing, initialised at'} ${show(written)}`);
    process.exit(0);
  }

  const worse = [];
  const better = [];
  for (const key of gated) {
    const was = valueOf(prior, key);
    const now = valueOf(current, key);
    const label = key === undefined ? what : key;
    if (higherIsBetter ? now < was : now > was) {
      worse.push(`${label} ${was} -> ${now} (${now > was ? '+' : ''}${now - was})`);
    } else if (now !== was) {
      better.push(`${label} ${was} -> ${now}`);
    }
  }
  if (worse.length > 0) {
    fail(name, [`FAIL: ${worse.join('; ')}.`, advice ?? `Fix the regression, or if it is intended: ${hint}`]);
  }
  if (ceiling !== undefined && written.strict === true && prior.strict !== true) {
    writeFileSync(path, serialise(written), 'utf8');
    console.log(`[${name}-ratchet] GRADUATED to strict: ${show(current)}`);
    process.exit(0);
  }
  if (better.length > 0) {
    console.log(`[${name}-ratchet] OK: improved ${better.join('; ')}. Lower the baseline in the same commit: ${hint}`);
  } else {
    console.log(`[${name}-ratchet] OK: ${what} unchanged at ${show(current)}.`);
  }
  process.exit(0);
}

/**
 * The ratchet for a tally by category (knip's issue types, dependency-cruiser's rules). Each
 * category's count may not rise; one that reaches 0 turns strict, and from then on any occurrence
 * fails, `--update` or not. The baseline is `{ strict: [...], totals: { <totalKey> }, <countsKey>: {...} }`.
 *
 * @param {object} spec
 * @param {string} spec.name
 * @param {string} spec.baseline
 * @param {Record<string, number>} spec.counts  this run's tally
 * @param {string} spec.countsKey   the field holding the tally in the baseline
 * @param {string} spec.totalKey    the field under `totals`
 * @param {boolean} [spec.newCategoriesPass]  a category the baseline never had is accepted (and
 *                                  recorded) instead of compared against 0
 * @param {string} [spec.script]
 */
export function categoryRatchet({ name, baseline, counts, countsKey, totalKey, newCategoriesPass = false, script }) {
  const path = resolve(process.cwd(), baseline);
  const hint = `pnpm ${script ?? `${name}:ratchet`}:update`;
  const prior = existsSync(path) ? readBaseline(name, path) : undefined;
  const priorCounts = prior?.[countsKey] ?? {};
  const strict = new Set(Array.isArray(prior?.strict) ? prior.strict : []);
  const newlyStrict = [];
  for (const category of new Set([...Object.keys(counts), ...Object.keys(priorCounts)])) {
    if ((counts[category] ?? 0) === 0 && !strict.has(category)) {
      strict.add(category);
      newlyStrict.push(category);
    }
  }

  const broken = [...strict].sort().filter((category) => (counts[category] ?? 0) > 0);
  if (broken.length > 0) {
    fail(name, [
      'STRICT-MODE VIOLATION:',
      ...broken.map((category) => `  ${category}: ${counts[category]} (strict, must be 0)`),
      'Fix the new occurrences. --update will NOT silence this.',
    ]);
  }

  const written = {
    strict: [...strict].sort(),
    totals: { [totalKey]: Object.values(counts).reduce((sum, count) => sum + count, 0) },
    [countsKey]: counts,
  };
  if (UPDATE || prior === undefined) {
    writeFileSync(path, serialise(written), 'utf8');
    console.log(`[${name}-ratchet] baseline ${UPDATE ? 'updated' : 'file missing, initialised'}: ${show(counts)}`);
    process.exit(0);
  }

  const brandNew = Object.keys(counts).filter((category) => !(category in priorCounts));
  const worse = Object.keys(counts)
    .filter((category) => !strict.has(category) && !(newCategoriesPass && brandNew.includes(category)))
    .filter((category) => counts[category] > (priorCounts[category] ?? 0))
    .map((category) => `  ${category}: ${priorCounts[category] ?? 0} -> ${counts[category]}`);
  if (worse.length > 0) {
    fail(name, ['FAIL:', ...worse, `Fix the new occurrences, or if they are intended: ${hint}`]);
  }
  if (newlyStrict.length > 0 || (newCategoriesPass && brandNew.length > 0)) {
    writeFileSync(path, serialise(written), 'utf8');
    if (newlyStrict.length > 0) {
      console.log(`[${name}-ratchet] GRADUATED to strict (count reached 0): ${newlyStrict.join(', ')}`);
    }
  }
  console.log(`[${name}-ratchet] OK.`);
  process.exit(0);
}
