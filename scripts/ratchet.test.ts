// SPDX-License-Identifier: AGPL-3.0-or-later
// The shared ratchet core (zephyrex/gates/ratchet.mjs), driven the way a ratchet script drives it:
// a child Node process, run in a scratch directory that holds the baseline.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const CORE = pathToFileURL(resolve(__dirname, '../packages/zephyrex/gates/ratchet.mjs')).href;

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ratchet-test-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Runs a ratchet script with this body in the scratch dir, as `node <script> [--update]`; its exit status. */
function runScript(body: string, update: boolean): number {
  const script = join(dir, 'ratchet-under-test.mjs');
  writeFileSync(script, `import { categoryRatchet, ratchet } from '${CORE}';\n${body}\n`);
  return spawnSync(process.execPath, [script, ...(update ? ['--update'] : [])], { cwd: dir }).status ?? -1;
}
/** Runs `<fn>(<spec>)` from the core; its exit status. */
const run = (fn: 'ratchet' | 'categoryRatchet', spec: object, update = false): number =>
  runScript(`${fn}(${JSON.stringify(spec)});`, update);
const baseline = (): string => readFileSync(join(dir, '.b'), 'utf8');
const seed = (text: string): void => writeFileSync(join(dir, '.b'), text);

describe('ratchet: one count', () => {
  it('initialises a missing baseline as a plain number', () => {
    expect(run('ratchet', { name: 't', baseline: '.b', current: 5 })).toBe(0);
    expect(baseline()).toBe('5\n');
  });

  it('holds and improves, fails a rise and leaves the baseline alone', () => {
    seed('5\n');
    expect(run('ratchet', { name: 't', baseline: '.b', current: 5 })).toBe(0);
    expect(run('ratchet', { name: 't', baseline: '.b', current: 4 })).toBe(0);
    expect(run('ratchet', { name: 't', baseline: '.b', current: 6 })).toBe(1);
    expect(baseline()).toBe('5\n');
  });

  it('rewrites the baseline on --update', () => {
    seed('5\n');
    expect(run('ratchet', { name: 't', baseline: '.b', current: 7 }, true)).toBe(0);
    expect(baseline()).toBe('7\n');
  });

  it('fails with status 2 on a baseline it cannot read', () => {
    seed('not a number');
    expect(run('ratchet', { name: 't', baseline: '.b', current: 1 })).toBe(2);
  });
});

describe('ratchet: several counts in a JSON baseline', () => {
  const spec = { name: 't', baseline: '.b', keys: ['a', 'b'] };

  it('gates each key on its own and keeps the JSON shape', () => {
    seed('{\n  "a": 2,\n  "b": 2\n}\n');
    expect(run('ratchet', { ...spec, current: { a: 1, b: 2 } })).toBe(0);
    expect(run('ratchet', { ...spec, current: { a: 1, b: 3 } })).toBe(1);
    expect(run('ratchet', { ...spec, current: { a: 1, b: 1 } }, true)).toBe(0);
    expect(JSON.parse(baseline())).toEqual({ a: 1, b: 1 });
  });

  it('may only rise when higher is better', () => {
    seed('{ "covered": 10, "total": 12 }');
    expect(run('ratchet', { ...spec, keys: ['covered'], higherIsBetter: true, current: { covered: 9, total: 12 } })).toBe(1);
    expect(run('ratchet', { ...spec, keys: ['covered'], higherIsBetter: true, current: { covered: 11, total: 12 } })).toBe(0);
  });
});

describe('ratchet: graduating to strict', () => {
  const spec = { name: 't', baseline: '.b', keys: ['failing'] };

  it('writes strict once the metric is perfect, then fails any step back even on --update', () => {
    seed('{ "failing": 1, "strict": false }');
    // The ceiling is a function, which cannot cross JSON, so this spec is written as code.
    const at = (failing: number, update = false): number =>
      runScript(
        `ratchet({ ...${JSON.stringify(spec)}, current: { failing: ${failing} }, ceiling: (c) => c.failing === 0 });`,
        update,
      );
    expect(at(0)).toBe(0);
    expect(JSON.parse(baseline())).toEqual({ failing: 0, strict: true });
    expect(at(1)).toBe(1);
    expect(at(1, true)).toBe(1);
  });
});

describe('categoryRatchet', () => {
  const spec = { name: 't', baseline: '.b', countsKey: 'counts', totalKey: 'total' };

  it('turns a category strict at 0 and fails it from then on', () => {
    seed(JSON.stringify({ strict: [], totals: { total: 3 }, counts: { a: 1, b: 2 } }));
    expect(run('categoryRatchet', { ...spec, counts: { a: 0, b: 2 } })).toBe(0);
    expect(JSON.parse(baseline())).toEqual({ strict: ['a'], totals: { total: 2 }, counts: { a: 0, b: 2 } });
    expect(run('categoryRatchet', { ...spec, counts: { a: 1, b: 2 } })).toBe(1);
    expect(run('categoryRatchet', { ...spec, counts: { a: 1, b: 2 } }, true)).toBe(1);
  });

  it('fails a rise, and fails or records a new category as asked', () => {
    seed(JSON.stringify({ strict: [], totals: { total: 1 }, counts: { a: 1 } }));
    expect(run('categoryRatchet', { ...spec, counts: { a: 2 } })).toBe(1);
    expect(run('categoryRatchet', { ...spec, counts: { a: 1, c: 1 } })).toBe(1);
    expect(run('categoryRatchet', { ...spec, counts: { a: 1, c: 1 }, newCategoriesPass: true })).toBe(0);
    expect(JSON.parse(baseline()).counts).toEqual({ a: 1, c: 1 });
  });

  it('initialises a missing baseline', () => {
    expect(run('categoryRatchet', { ...spec, counts: { a: 1 } })).toBe(0);
    expect(existsSync(join(dir, '.b'))).toBe(true);
  });
});

/** Runs a script with this body in the scratch dir, with these environment variables; its status and stderr. */
function runWithEnv(body: string, env: Record<string, string> = {}): { status: number; stderr: string } {
  const script = join(dir, 'core-under-test.mjs');
  writeFileSync(script, `import { concurrencyFromEnv, runJsonReport } from '${CORE}';\n${body}\n`);
  const child = spawnSync(process.execPath, [script], { cwd: dir, env: { ...process.env, ...env }, encoding: 'utf8' });
  return { status: child.status ?? -1, stderr: child.stderr };
}

describe('concurrencyFromEnv: a worker count from the environment', () => {
  const read = (value?: string) =>
    runWithEnv(
      `console.error(JSON.stringify(concurrencyFromEnv('t', 'T_CONCURRENCY', '2')));`,
      value === undefined ? {} : { T_CONCURRENCY: value },
    );

  it.each([
    [undefined, '"2"'],
    ['', '"2"'],
    ['4', '"4"'],
    [' 3 ', '"3"'],
    ['auto', '"auto"'],
    ['off', '"off"'],
    ['1', '"off"'],
  ])('%j gives %s', (value, expected) => {
    const { status, stderr } = read(value);
    expect(status).toBe(0);
    expect(stderr.trim()).toBe(expected);
  });

  it.each(['0', '-2', 'two', '2.5'])('rejects %j with status 2 and names the variable', (value) => {
    const { status, stderr } = read(value);
    expect(status).toBe(2);
    expect(stderr).toContain(`T_CONCURRENCY must be a worker count, auto or off; got "${value}"`);
  });
});

describe('runJsonReport: a tool that wrote no report', () => {
  it('says a silent or killed tool was probably killed for memory', () => {
    const silent = runWithEnv(`runJsonReport('t', 'true');`);
    expect(silent.status).toBe(2);
    expect(silent.stderr).toContain('printed nothing');
    expect(silent.stderr).toContain('probably killed for memory (OOM)');

    const killed = runWithEnv(`runJsonReport('t', 'echo working; kill -KILL $$');`);
    expect(killed.status).toBe(2);
    expect(killed.stderr).toContain('was killed');
    expect(killed.stderr).toContain('working');
  });

  it('keeps the crash message, with the output, for a tool that failed in words', () => {
    const crashed = runWithEnv(`runJsonReport('t', 'echo "no such file" >&2; exit 3');`);
    expect(crashed.status).toBe(2);
    expect(crashed.stderr).toContain('wrote no report (it crashed)');
    expect(crashed.stderr).toContain('no such file');
    expect(crashed.stderr).not.toContain('OOM');
  });
});
