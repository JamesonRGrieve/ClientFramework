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
import { exec as execCallback, execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';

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

/** runTool without blocking, so a pool (runPool) can run several at once. */
export async function runToolAsync(command, options) {
  return (await execAsync(command, options)).printed;
}

const MAX_BUFFER = 256 * 1024 * 1024;

/** How a tool ended: what it printed, its exit status, the signal that killed it, whether it was silent. */
function ended(error, out, err, stderr) {
  return {
    printed: `${out}${stderr ? err : ''}`,
    status:
      error === null
        ? 0
        : typeof error.status === 'number'
          ? error.status
          : typeof error.code === 'number'
            ? error.code
            : null,
    signal: error?.signal ?? null,
    silent: `${out}${err}`.trim() === '',
  };
}

/** runTool, with how the tool ended (see ended). */
function exec(command, { stderr = true, maxBuffer = MAX_BUFFER } = {}) {
  try {
    const out = execSync(command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer, shell: '/bin/bash' });
    return ended(null, out, '', stderr);
  } catch (error) {
    return ended(error, error.stdout?.toString() ?? '', error.stderr?.toString() ?? '', stderr);
  }
}

/** exec without blocking. */
function execAsync(command, { stderr = true, maxBuffer = MAX_BUFFER } = {}) {
  return new Promise((_resolve) => {
    const child = execCallback(command, { encoding: 'utf8', maxBuffer, shell: '/bin/bash' }, (error, out, err) =>
      _resolve(ended(error, out ?? '', err ?? '', stderr)),
    );
    child.stdin?.end();
  });
}

/**
 * How many units a pooled ratchet runs at once, from the environment variable `variable` (a whole
 * number, 1 or more). Unset or empty gives `fallback`; anything else fails the ratchet with status 2.
 */
export function jobsFromEnv(name, variable, fallback) {
  const value = (process.env[variable] ?? '').trim();
  if (value === '') {
    return fallback;
  }
  if (!/^[1-9]\d*$/.test(value)) {
    return fail(name, [`${variable} must be a whole number, 1 or more; got "${value}".`], 2);
  }
  return Number(value);
}

/**
 * Runs `task` over `units`, at most `jobs` at a time, starting them in order; the results come back
 * in the order of `units`. A ratchet whose units ran one after another left most of a lane idle:
 * 2026-12-07, zc-prof2 (4 cores), lint's 7 ESLint runs took 316 s at about 2 cores and
 * type-coverage's 37 programs 277 s at one, so the whole check's tasks took 735 s. Two at a time
 * (zc-pool1, 2026-12-08): type-coverage 165 s at 1763 MB; lint 224 s but 6956 MB, and the whole
 * check's 15 tasks 8043 MB of an 8 GB lane, so lint's default stays at one.
 */
export async function runPool(units, jobs, task) {
  const results = new Array(units.length);
  let next = 0;
  // Each worker takes the next unit when its last one is done, until none are left.
  const worker = async () => {
    if (next >= units.length) {
      return;
    }
    const index = next++;
    results[index] = await task(units[index], index);
    await worker();
  };
  await Promise.all(Array.from({ length: Math.min(jobs, units.length) }, worker));
  return results;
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

let reports = 0;
/** A temp path for one report; a counter keeps runs in one process apart. */
const reportPath = (name) => resolve(tmpdir(), `zephyrex-gates-${name}-${process.pid}-${reports++}.json`);

/**
 * Runs a tool that writes a JSON report to a file (`{out}` in `command` is replaced with a temp
 * path), and parses it. Only the file is trusted: a tool's stdout can carry other diagnostics. A
 * missing or unparsable report means the tool crashed, which fails the ratchet with status 2.
 */
export function runJsonReport(name, command) {
  const out = reportPath(name);
  return readReport(name, out, exec(command.replaceAll('{out}', `"${out}"`)));
}

/** runJsonReport without blocking, so a pool (runPool) can run several at once. */
export async function runJsonReportAsync(name, command) {
  const out = reportPath(name);
  return readReport(name, out, await execAsync(command.replaceAll('{out}', `"${out}"`)));
}

/** The report a tool wrote to `out`, parsed; a missing or unparsable one fails the ratchet with status 2. */
function readReport(name, out, { printed, status, signal, silent }) {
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
    // A worker past V8's heap limit (ERR_WORKER_OUT_OF_MEMORY) is not the cgroup's OOM killer:
    // memory is free, one heap is full. ESLint then exits 2 without a report.
    const heap = /JS heap out of memory|ERR_WORKER_OUT_OF_MEMORY/.test(printed);
    fail(
      name,
      [
        heap
          ? `FAIL: the tool wrote no report: a worker reached V8's heap limit (memory was not the cgroup's). Lint: fewer packages per run (LINT_BATCH=2).`
          : 'FAIL: the tool wrote no report (it crashed).',
        'End of its output:',
        printed.slice(-2000),
      ],
      2,
    );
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

/** Whether a workspace package builds a dist/: its package.json has a compile script. */
function compiles(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts?.compile !== undefined;
  } catch {
    return false;
  }
}

/**
 * The workspace packages (packages/*, with a src/ and a compile script) whose dist/ is missing or
 * older than a source file it compiles from, each as `{ dir, built, newer }`: `built` is 0 for a
 * missing dist/, `newer` the newer source files. finish-dist writes dist/package.json after tsc, so
 * its mtime stamps the whole build. An app, with no packages/, has none.
 */
export function staleWorkspaceDists(root = '.') {
  const packages = join(root, 'packages');
  if (!existsSync(packages)) {
    return [];
  }
  // What a compile reads (tsconfig.compile.json, tsconfig.package.compile.json): no tests,
  // stories, mock servers or docs.
  const compiled = (file) => /\.(tsx?|css)$/.test(file) && !/\.(test|stories|mocks)\.tsx?$/.test(file);
  return readdirSync(packages, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(packages, entry.name))
    .filter((dir) => existsSync(join(dir, 'src')) && compiles(dir))
    .map((dir) => {
      const stamp = join(dir, 'dist/package.json');
      const built = existsSync(stamp) ? statSync(stamp).mtimeMs : 0;
      const newer = readdirSync(join(dir, 'src'), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && compiled(entry.name) && !entry.parentPath.includes('__tests__'))
        .map((entry) => join(entry.parentPath, entry.name))
        .filter((file) => statSync(file).mtimeMs > built);
      return { dir: relative(root, dir), built, newer: newer.map((file) => relative(root, file)) };
    })
    .filter((pkg) => pkg.built === 0 || pkg.newer.length > 0);
}

/**
 * Fails the ratchet with status 2 when any workspace package's dist/ is missing or stale. Each
 * package program reads its workspace siblings, zephyrex among them, from their declarations
 * (tsconfig.package.json), so a stale dist/ leaves exports unresolved and moves the lint,
 * type-coverage and tsc counts with no error of its own (2026-12-07: zc-chk3 lint 130 -> 298 on a
 * two-day-old zephyrex dist/; zc-merge6 lint 130 -> 224 and 22 tsc errors with four packages'
 * dist/ missing). `pnpm check` compiles the stale ones first; this catches a ratchet run on its own.
 */
export function requireFreshWorkspaceDists(name, root = '.') {
  const stale = staleWorkspaceDists(root);
  if (stale.length > 0) {
    fail(
      name,
      [
        `FAIL: ${stale.length} workspace package(s) have a dist/ missing or older than src/: compile them first (pnpm compile:stale).`,
        'Package programs read their workspace siblings from dist/, so a stale one moves this count.',
        ...stale
          .slice(0, 10)
          .map((pkg) =>
            pkg.built === 0
              ? `  missing: ${pkg.dir}/dist`
              : `  stale: ${pkg.dir} (${pkg.newer.length} newer source file(s), first ${pkg.newer[0]})`,
          ),
        ...(stale.length > 10 ? [`  and ${stale.length - 10} more`] : []),
      ],
      2,
    );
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
  // A count baseline is a bare number, which JSON parses as one; the rest are JSON objects.
  const raw = readFileSync(path, 'utf8').trim();
  try {
    return JSON.parse(raw);
  } catch (error) {
    return fail(name, `cannot parse baseline at ${path}: ${error.message}`, 2);
  }
};

const serialise = (value) => (typeof value === 'number' ? `${value}\n` : `${JSON.stringify(value, null, 2)}\n`);
const show = (value) => (typeof value === 'number' ? String(value) : JSON.stringify(value));

/**
 * One finding as a failure lists it: `path:line: what`, the path relative to where the ratchet
 * runs (tools report absolute paths), the line left out when the tool gives none.
 */
export const finding = (file, line, what) => {
  const path = typeof file === 'string' && isAbsolute(file) ? relative(process.cwd(), file) : String(file ?? '?');
  return `${path}${line === undefined || line === null ? '' : `:${line}`}: ${what}`;
};

/** How many findings a failure lists before it says how many more there are. */
const FINDINGS_SHOWN = 100;

/**
 * The lines naming what to fix, for a failure: each finding (`file: name`) of the regressed
 * metrics or categories. A baseline holds counts, not findings, so every current finding of a
 * regressed one is listed; the new ones are among them.
 *
 * @param {string[] | Record<string, string[]> | undefined} findings  one list, or a list per key
 * @param {Array<string | undefined>} regressed  the keys (or categories) that got worse
 */
function findingLines(findings, regressed) {
  if (findings === undefined) {
    return [];
  }
  const lists = Array.isArray(findings)
    ? [['', findings]]
    : regressed.filter((key) => key !== undefined && findings[key]?.length > 0).map((key) => [key, findings[key]]);
  return lists.flatMap(([key, list]) => [
    `${key === '' ? 'Findings' : key} (${list.length}):`,
    ...list.slice(0, FINDINGS_SHOWN).map((line) => `  ${line}`),
    ...(list.length > FINDINGS_SHOWN ? [`  ... and ${list.length - FINDINGS_SHOWN} more`] : []),
  ]);
}

/**
 * A graduating metric's baseline: `strict` turns true once `ceiling` says the metric is perfect and
 * stays true; a step back from a strict ceiling fails, `--update` or not.
 */
function withCeiling({ name, current, prior, ceiling, what, findings, gated }) {
  const atCeiling = ceiling(current);
  if (prior?.strict === true && !atCeiling) {
    fail(name, [
      `STRICT-MODE VIOLATION: ${what} stepped back from its ceiling: ${show(current)}`,
      ...findingLines(findings, gated),
    ]);
  }
  return { ...current, strict: prior?.strict === true || atCeiling };
}

/** Each gated field's move from the baseline, as `worse` (with its keys) and `better` message parts. */
function compareCounts({ prior, current, gated, higherIsBetter, what }) {
  // A field the baseline lacks counts as 0.
  const countOf = (source, key) => Number((key === undefined ? source : source?.[key]) ?? 0);
  const worse = [];
  const worseKeys = [];
  const better = [];
  for (const key of gated) {
    const was = countOf(prior, key);
    const now = countOf(current, key);
    const label = key === undefined ? what : key;
    if (higherIsBetter ? now < was : now > was) {
      worse.push(`${label} ${was} -> ${now} (${now > was ? '+' : ''}${now - was})`);
      worseKeys.push(key);
    } else if (now !== was) {
      better.push(`${label} ${was} -> ${now}`);
    }
  }
  return { worse, worseKeys, better };
}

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
 * @param {string[] | Record<string, string[]>} [spec.findings]  what was counted, as `file: name`
 *                                     lines (one list, or one per key): a failure lists them
 */
export function ratchet({
  name,
  baseline,
  current,
  keys,
  higherIsBetter = false,
  ceiling,
  script,
  advice,
  what = 'count',
  findings,
}) {
  const path = resolve(process.cwd(), baseline);
  const hint = `pnpm ${script ?? `${name}:ratchet`}:update`;
  const prior = existsSync(path) ? readBaseline(name, path) : undefined;
  const gated = keys ?? [undefined];
  const written = ceiling === undefined ? current : withCeiling({ name, current, prior, ceiling, what, findings, gated });

  if (UPDATE || prior === undefined) {
    writeFileSync(path, serialise(written), 'utf8');
    console.log(`[${name}-ratchet] baseline ${UPDATE ? 'updated to' : 'file missing, initialised at'} ${show(written)}`);
    process.exit(0);
  }

  const { worse, worseKeys, better } = compareCounts({ prior, current, gated, higherIsBetter, what });
  if (worse.length > 0) {
    fail(name, [
      `FAIL: ${worse.join('; ')}.`,
      ...findingLines(findings, worseKeys),
      advice ?? `Fix the regression, or if it is intended: ${hint}`,
    ]);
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

/** The baseline's strict categories, joined by every category whose count is now 0 (`newlyStrict`). */
function graduateCategories(prior, priorCounts, counts) {
  const strict = new Set(Array.isArray(prior?.strict) ? prior.strict : []);
  const newlyStrict = [];
  for (const category of new Set([...Object.keys(counts), ...Object.keys(priorCounts)])) {
    if ((counts[category] ?? 0) === 0 && !strict.has(category)) {
      strict.add(category);
      newlyStrict.push(category);
    }
  }
  return { strict, newlyStrict };
}

/** The categories, neither strict nor let through as new, whose count rose above the baseline's. */
const regressedCategories = ({ counts, priorCounts, strict, passing }) =>
  Object.keys(counts)
    .filter((category) => !strict.has(category) && !passing.includes(category))
    .filter((category) => counts[category] > (priorCounts[category] ?? 0));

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
 * @param {Record<string, string[]>} [spec.findings]  each category's occurrences as `file: name`
 *                                  lines: a failure lists those of every regressed category
 */
export function categoryRatchet({
  name,
  baseline,
  counts,
  countsKey,
  totalKey,
  newCategoriesPass = false,
  script,
  findings,
}) {
  const path = resolve(process.cwd(), baseline);
  const hint = `pnpm ${script ?? `${name}:ratchet`}:update`;
  const prior = existsSync(path) ? readBaseline(name, path) : undefined;
  const priorCounts = prior?.[countsKey] ?? {};
  const { strict, newlyStrict } = graduateCategories(prior, priorCounts, counts);

  const broken = [...strict].sort().filter((category) => (counts[category] ?? 0) > 0);
  if (broken.length > 0) {
    fail(name, [
      'STRICT-MODE VIOLATION:',
      ...broken.map((category) => `  ${category}: ${counts[category]} (strict, must be 0)`),
      ...findingLines(findings, broken),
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
  const regressed = regressedCategories({ counts, priorCounts, strict, passing: newCategoriesPass ? brandNew : [] });
  if (regressed.length > 0) {
    fail(name, [
      'FAIL:',
      ...regressed.map((category) => `  ${category}: ${priorCounts[category] ?? 0} -> ${counts[category]}`),
      ...findingLines(findings, regressed),
      `Fix the new occurrences, or if they are intended: ${hint}`,
    ]);
  }
  const improved = Object.keys({ ...priorCounts, ...counts })
    .filter((category) => (counts[category] ?? 0) < (priorCounts[category] ?? 0))
    .map((category) => `${category} ${priorCounts[category]} -> ${counts[category] ?? 0}`);
  if (improved.length > 0) {
    console.log(`[${name}-ratchet] improved: ${improved.join('; ')}. Lower the baseline in the same commit: ${hint}`);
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
