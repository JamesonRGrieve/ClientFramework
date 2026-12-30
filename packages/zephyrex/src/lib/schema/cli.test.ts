// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { main, parseArgs, type SchemaIo, USAGE } from './cli';
import { generateZodModule } from './gqlToZod';
import { parseIntrospection } from './introspection';

// Literal paths, from the package (its own runs) or the workspace root (the gate's).
const fixtureText = existsSync('src/lib/schema/schema.fixture.json')
  ? readFileSync('src/lib/schema/schema.fixture.json', 'utf8')
  : readFileSync('packages/zephyrex/src/lib/schema/schema.fixture.json', 'utf8');
const fixture = z.json().parse(JSON.parse(fixtureText));
const GRAPHQL_URL = 'http://localhost:1996/graphql';
const SAVED = 'schema.json';
const OUT = 'src/schema.generated.ts';

interface FakeIo extends SchemaIo {
  files: Map<string, string>;
  logged: string[];
  errors: string[];
}

function fakeIo(files: Record<string, string> = {}, env: Record<string, string> = {}): FakeIo {
  const store = new Map(Object.entries(files));
  const logged: string[] = [];
  const errors: string[] = [];
  return {
    files: store,
    logged,
    errors,
    env,
    readText: async (path: string): Promise<string> => {
      const text = store.get(path);
      return text === undefined ? Promise.reject(new Error(`ENOENT: ${path}`)) : Promise.resolve(text);
    },
    writeText: async (path: string, text: string): Promise<void> => {
      store.set(path, text);
      return Promise.resolve();
    },
    fetch: vi.fn<typeof fetch>(async () => Promise.resolve(new Response(JSON.stringify({ data: fixture })))),
    log: (line: string): void => {
      logged.push(line);
    },
    error: (line: string): void => {
      errors.push(line);
    },
  };
}

const savedText = `${JSON.stringify(fixture, null, 2)}\n`;
const expectedModule = generateZodModule(parseIntrospection(fixture), { source: SAVED });

describe('zephyrex-schema', () => {
  it('fetches the schema in development, saves a copy and writes the module', async () => {
    const io = fakeIo();
    expect(await main(['--url', GRAPHQL_URL, '--out', OUT, '--save', SAVED], io)).toBe(0);
    expect(io.files.get(OUT)).toBe(expectedModule);
    expect(parseIntrospection(z.json().parse(JSON.parse(io.files.get(SAVED) ?? 'null')))).toEqual(
      parseIntrospection(fixture),
    );
    expect(io.logged).toEqual([`Saved the schema to ${SAVED}.`, `Wrote ${OUT}.`]);
  });

  it('writes the same module from the saved copy, with no server to ask', async () => {
    const io = fakeIo({ [SAVED]: savedText });
    expect(await main(['--from', SAVED, '--out', OUT], io)).toBe(0);
    expect(io.files.get(OUT)).toBe(expectedModule);
    expect(io.fetch).not.toHaveBeenCalled();
  });

  it('checks the module against the schema, writing nothing', async () => {
    const current = fakeIo({ [SAVED]: savedText, [OUT]: expectedModule });
    expect(await main(['--from', SAVED, '--out', OUT, '--check'], current)).toBe(0);
    expect(current.logged).toEqual([`${OUT} matches the schema.`]);

    const stale = fakeIo({ [SAVED]: savedText, [OUT]: '// an older schema\n' });
    expect(await main(['--from', SAVED, '--out', OUT, '--check'], stale)).toBe(1);
    expect(stale.files.get(OUT)).toBe('// an older schema\n');
    expect(stale.errors).toEqual([`${OUT} is out of date with the schema: run zephyrex-schema again without --check.`]);

    const missing = fakeIo({ [SAVED]: savedText });
    expect(await main(['--from', SAVED, '--out', OUT, '--check'], missing)).toBe(1);
  });

  it('sends credentials from the environment variables it is told, never from the command line', async () => {
    const io = fakeIo({}, { ZX_TOKEN: 'token-value', ZX_KEY: 'key-value' });
    expect(await main(['--url', GRAPHQL_URL, '--out', OUT, '--token-env', 'ZX_TOKEN', '--api-key-env', 'ZX_KEY'], io)).toBe(
      0,
    );
    const init = vi.mocked(io.fetch).mock.lastCall?.[1];
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer token-value', 'X-API-Key': 'key-value' });

    const unset = fakeIo();
    expect(await main(['--url', GRAPHQL_URL, '--out', OUT, '--token-env', 'ZX_TOKEN'], unset)).toBe(2);
    expect(unset.errors).toEqual(['The environment variable ZX_TOKEN is not set.']);
  });

  it('takes scalars named on the command line', async () => {
    const io = fakeIo({ [SAVED]: savedText });
    expect(await main(['--from', SAVED, '--out', OUT, '--scalar', 'UUID=string'], io)).toBe(0);
    expect(io.files.get(OUT)).toContain('  id: z.string(),\n  role: RoleSchema,');
  });

  it('says what went wrong with a file that is not JSON, or a server that refuses', async () => {
    const notJson = fakeIo({ [SAVED]: 'not json' });
    expect(await main(['--from', SAVED, '--out', OUT], notJson)).toBe(1);
    expect(notJson.errors).toEqual([`${SAVED} is not JSON.`]);

    const refused = fakeIo();
    refused.fetch = vi.fn<typeof fetch>(async () =>
      Promise.resolve(new Response(JSON.stringify({ data: null, errors: [{ message: 'introspection disabled' }] }))),
    );
    expect(await main(['--url', GRAPHQL_URL, '--out', OUT], refused)).toBe(1);
    expect(refused.errors[0]).toContain('The server refused to describe its schema: introspection disabled.');
    expect(refused.files.has(OUT)).toBe(false);
  });

  it('writes no address into the module, whatever the URL holds', async () => {
    const io = fakeIo();
    const withCredentials = 'https://admin:hunter2@dev.example/graphql?token=abc';
    expect(await main(['--url', withCredentials, '--out', OUT], io)).toBe(0);
    const written = io.files.get(OUT) ?? '';
    expect(written.split('\n')[0]).toBe(
      '// Generated by zephyrex-schema from a running server. Do not edit: run zephyrex-schema again.',
    );
    for (const part of ['hunter2', 'admin', 'dev.example', 'token']) {
      expect(written).not.toContain(part);
    }
  });

  it('answers a usage error with its reason and the usage', async () => {
    const io = fakeIo();
    expect(await main(['--out', OUT], io)).toBe(2);
    expect(io.errors).toEqual(['Name the schema with one of --url or --from.', USAGE]);
  });
});

describe('parseArgs', () => {
  it('reads every option', () => {
    expect(
      parseArgs(['--url', GRAPHQL_URL, '--out', OUT, '--save', SAVED, '--scalar', 'Money=string', '--scalar', 'Big=number']),
    ).toEqual({
      url: GRAPHQL_URL,
      from: undefined,
      out: OUT,
      save: SAVED,
      tokenEnv: undefined,
      apiKeyEnv: undefined,
      scalars: { Money: 'string', Big: 'number' },
      check: false,
    });
  });

  it.each([
    [['--from', SAVED], 'Name the module to write with --out.'],
    [['--url', GRAPHQL_URL, '--from', SAVED, '--out', OUT], 'Name the schema with one of --url or --from.'],
    [['--from', SAVED, '--out'], '--out needs a value.'],
    [['--from', '--out', OUT], '--from needs a value.'],
    [['--from', SAVED, '--out', OUT, '--force'], 'Unknown option --force.'],
    [
      ['--from', SAVED, '--out', OUT, '--scalar', 'Money'],
      '--scalar Money: expected <Name>=<string|number|integer|boolean|date|datetime|uuid|json|file>.',
    ],
    [
      ['--from', SAVED, '--out', OUT, '--scalar', 'Money=float'],
      '--scalar Money=float: expected <Name>=<string|number|integer|boolean|date|datetime|uuid|json|file>.',
    ],
  ])('refuses %j', (args, message) => {
    expect(() => parseArgs(args)).toThrow(message);
  });
});
