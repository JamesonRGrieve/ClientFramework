// SPDX-License-Identifier: AGPL-3.0-or-later
// The shared ratchet core (zephyrex/gates/ratchet.mjs), driven the way a ratchet script drives it:
// a child Node process, run in a scratch directory that holds the baseline.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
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
  return runScriptFor(body, update).status;
}
/** Runs a ratchet script with this body; its exit status and everything it printed. */
function runScriptFor(body: string, update: boolean): { status: number; output: string } {
  const script = join(dir, 'ratchet-under-test.mjs');
  writeFileSync(script, `import { categoryRatchet, finding, ratchet } from '${CORE}';\n${body}\n`);
  const child = spawnSync(process.execPath, [script, ...(update ? ['--update'] : [])], { cwd: dir, encoding: 'utf8' });
  return { status: child.status ?? -1, output: `${child.stdout}${child.stderr}` };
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
    expect(run('ratchet', { ...spec, keys: ['covered'], higherIsBetter: true, current: { covered: 11, total: 12 } })).toBe(
      0,
    );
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

describe('findings: a failure names what to fix', () => {
  const output = (fn: 'ratchet' | 'categoryRatchet', spec: object): { status: number; output: string } =>
    runScriptFor(`${fn}(${JSON.stringify(spec)});`, false);

  it('lists the findings under a regression, and not on a pass', () => {
    seed('1\n');
    const spec = { name: 't', baseline: '.b', findings: ['a.ts:3: no-any', 'b.ts:9: no-any'] };
    const failed = output('ratchet', { ...spec, current: 2 });
    expect(failed.status).toBe(1);
    expect(failed.output).toContain('a.ts:3: no-any');
    expect(failed.output).toContain('b.ts:9: no-any');
    expect(output('ratchet', { ...spec, current: 1 }).output).not.toContain('a.ts:3');
  });

  it('lists only the keys that regressed', () => {
    seed('{ "a": 1, "b": 1 }\n');
    const failed = output('ratchet', {
      name: 't',
      baseline: '.b',
      keys: ['a', 'b'],
      current: { a: 2, b: 1 },
      findings: { a: ['a.ts: rose'], b: ['b.ts: held'] },
    });
    expect(failed.status).toBe(1);
    expect(failed.output).toContain('a.ts: rose');
    expect(failed.output).not.toContain('b.ts: held');
  });

  it('lists a regressed or strict category, and reports improvements on a pass', () => {
    seed('{ "strict": ["types"], "totals": { "total": 3 }, "counts": { "exports": 2, "types": 0, "files": 1 } }\n');
    const spec = { name: 't', baseline: '.b', countsKey: 'counts', totalKey: 'total' };
    const failed = output('categoryRatchet', {
      ...spec,
      counts: { exports: 3, types: 1, files: 1 },
      findings: { exports: ['x.ts:1: unusedExport'], types: ['y.ts:2: UnusedType'], files: ['z.ts: unused file'] },
    });
    expect(failed.status).toBe(1);
    expect(failed.output).toContain('y.ts:2: UnusedType');
    expect(failed.output).not.toContain('z.ts');
    const passed = output('categoryRatchet', { ...spec, counts: { exports: 1, types: 0, files: 1 } });
    expect(passed.status).toBe(0);
    expect(passed.output).toContain('exports 2 -> 1');
  });

  it('cuts a long list short and says how many more', () => {
    seed('0\n');
    const findings = Array.from({ length: 105 }, (_, i) => `f${i}.ts: x`);
    const failed = output('ratchet', { name: 't', baseline: '.b', current: 105, findings });
    expect(failed.output).toContain('f99.ts: x');
    expect(failed.output).not.toContain('f100.ts: x');
    expect(failed.output).toContain('... and 5 more');
  });

  it('formats one finding with its path relative to where the ratchet runs', () => {
    const printed = runScriptFor(
      `console.log(finding(${JSON.stringify(join(dir, 'src', 'a.ts'))}, 4, 'no-any')); console.log(finding('b.ts', undefined, 'x'));`,
      false,
    ).output;
    expect(printed).toContain(`${join('src', 'a.ts')}:4: no-any`);
    expect(printed).toContain('b.ts: x');
  });
});

/** Runs a script with this body in the scratch dir, with these environment variables; its status and stderr. */
function runWithEnv(body: string, env: Record<string, string> = {}): { status: number; stderr: string } {
  const script = join(dir, 'core-under-test.mjs');
  writeFileSync(
    script,
    `import { concurrencyFromEnv, requireFreshFrameworkDist, runJsonReport } from '${CORE}';\n${body}\n`,
  );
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

  it('names V8 heap limit, not the OOM killer, for a worker out of heap', () => {
    const heap = runWithEnv(
      `runJsonReport('t', 'echo "Error [ERR_WORKER_OUT_OF_MEMORY]: Worker terminated due to reaching memory limit: JS heap out of memory" >&2; exit 2');`,
    );
    expect(heap.status).toBe(2);
    expect(heap.stderr).toContain("a worker reached V8's heap limit");
    expect(heap.stderr).toContain('LINT_BATCH=4');
    expect(heap.stderr).toContain('ERR_WORKER_OUT_OF_MEMORY');
    expect(heap.stderr).not.toContain('OOM');
  });
});

describe('requireFreshFrameworkDist: the extension packages read zephyrex from dist/', () => {
  const file = (path: string, seconds: number): void => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), '');
    utimesSync(join(dir, path), seconds, seconds);
  };
  const STAMP = 'packages/zephyrex/dist/lib/zephyrex/index.d.ts';
  const check = () => runWithEnv(`requireFreshFrameworkDist('t');`);

  it('passes outside the framework (no packages/zephyrex/src), and with a dist/ newer than its source', () => {
    expect(check().status).toBe(0);
    file('packages/zephyrex/src/lib/a.ts', 1000);
    file(STAMP, 2000);
    expect(check().status).toBe(0);
  });

  it('ignores tests, stories and __tests__, which the compile leaves out', () => {
    file(STAMP, 2000);
    file('packages/zephyrex/src/lib/a.test.ts', 3000);
    file('packages/zephyrex/src/lib/a.stories.tsx', 3000);
    file('packages/zephyrex/src/__tests__/b.ts', 3000);
    expect(check().status).toBe(0);
  });

  it('fails with status 2, naming the newer source, when dist/ is older or missing', () => {
    file('packages/zephyrex/src/lib/a.ts', 3000);
    const missing = check();
    expect(missing.status).toBe(2);
    expect(missing.stderr).toContain('packages/zephyrex/dist is missing: compile zephyrex first');
    file(STAMP, 2000);
    const stale = check();
    expect(stale.status).toBe(2);
    expect(stale.stderr).toContain('older than 1 source file(s): compile zephyrex first');
    expect(stale.stderr).toContain('newer: packages/zephyrex/src/lib/a.ts');
  });
});
