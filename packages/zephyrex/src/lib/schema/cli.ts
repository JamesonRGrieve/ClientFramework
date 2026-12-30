// SPDX-License-Identifier: AGPL-3.0-or-later
// zephyrex-schema: writes an app's zod models from the server's GraphQL schema.
//
//   zephyrex-schema --url http://localhost:1996/graphql --out src/schema.generated.ts --save schema.json
//   zephyrex-schema --from schema.json --out src/schema.generated.ts           # production, CI
//   zephyrex-schema --from schema.json --out src/schema.generated.ts --check   # fails when stale
//
// In development it asks a running server (local or a dev server) for its schema, and --save keeps
// a copy to commit; a production build, which has no server to ask (introspection is off there),
// reads that copy. Credentials come from environment variables named on the command line, never
// from the command line itself. The file system and network arrive as `SchemaIo`, so this module
// runs anywhere; bin/zephyrex-schema.mjs gives it Node's.
import { z } from 'zod';
import type { JsonValue } from '../zephyrex/client';
import { DEFAULT_SCALARS, generateZodModule, SCALAR_KINDS, type ScalarKind } from './gqlToZod';
import { fetchIntrospection, type IntrospectionSchema, parseIntrospection } from './introspection';

export interface SchemaIo {
  readText: (path: string) => Promise<string>;
  writeText: (path: string, text: string) => Promise<void>;
  fetch: typeof fetch;
  env: Readonly<Record<string, string | undefined>>;
  log: (line: string) => void;
  error: (line: string) => void;
}

export const USAGE = `Usage: zephyrex-schema (--url <GraphQL URL> | --from <saved schema.json>) --out <module.ts>
  [--save <schema.json>]     keep the fetched schema, to commit for production builds
  [--token-env <VAR>]        send the bearer token in environment variable VAR
  [--api-key-env <VAR>]      send the API key in environment variable VAR as X-API-Key
  [--scalar <Name>=<kind>]   the zod type of a scalar (${SCALAR_KINDS.join(', ')}); repeatable
  [--check]                  write nothing; fail when <module.ts> is not what the schema gives`;

interface Options {
  url: string | undefined;
  from: string | undefined;
  out: string;
  save: string | undefined;
  tokenEnv: string | undefined;
  apiKeyEnv: string | undefined;
  scalars: Record<string, ScalarKind>;
  check: boolean;
}

const VALUE_FLAGS = new Set(['--url', '--from', '--out', '--save', '--token-env', '--api-key-env', '--scalar']);
const ScalarKindSchema = z.enum(SCALAR_KINDS);

class UsageError extends Error {}

function scalarOption(value: string): [string, ScalarKind] {
  const [name = '', kind = ''] = value.split('=');
  const parsed = ScalarKindSchema.safeParse(kind);
  if (name === '' || !parsed.success) {
    throw new UsageError(`--scalar ${value}: expected <Name>=<${SCALAR_KINDS.join('|')}>.`);
  }
  return [name, parsed.data];
}

/** The options a command line names. */
export function parseArgs(args: readonly string[]): Options {
  const values = new Map<string, string>();
  const scalars: Record<string, ScalarKind> = {};
  let check = false;
  for (let index = 0; index < args.length; index += 1) {
    const flag = args.at(index) ?? '';
    if (flag === '--check') {
      check = true;
      continue;
    }
    if (!VALUE_FLAGS.has(flag)) {
      throw new UsageError(`Unknown option ${flag}.`);
    }
    const value = args.at(index + 1);
    if (value === undefined || value.startsWith('--')) {
      throw new UsageError(`${flag} needs a value.`);
    }
    index += 1;
    if (flag === '--scalar') {
      const [name, kind] = scalarOption(value);
      scalars[name] = kind;
    } else {
      values.set(flag, value);
    }
  }
  const url = values.get('--url');
  const from = values.get('--from');
  const out = values.get('--out');
  if ((url === undefined) === (from === undefined)) {
    throw new UsageError('Name the schema with one of --url or --from.');
  }
  if (out === undefined) {
    throw new UsageError('Name the module to write with --out.');
  }
  return {
    url,
    from,
    out,
    save: values.get('--save'),
    tokenEnv: values.get('--token-env'),
    apiKeyEnv: values.get('--api-key-env'),
    scalars,
    check,
  };
}

function credential(io: SchemaIo, variable: string | undefined): string | undefined {
  if (variable === undefined) {
    return undefined;
  }
  const value = io.env[variable];
  if (value === undefined || value === '') {
    throw new UsageError(`The environment variable ${variable} is not set.`);
  }
  return value;
}

async function readSchema(options: Options, io: SchemaIo): Promise<IntrospectionSchema> {
  if (options.from !== undefined) {
    let json: JsonValue;
    try {
      json = z.json().parse(JSON.parse(await io.readText(options.from)));
    } catch {
      throw new Error(`${options.from} is not JSON.`);
    }
    return parseIntrospection(json);
  }
  const bearer = credential(io, options.tokenEnv);
  const key = credential(io, options.apiKeyEnv);
  const headers: Record<string, string> = {
    ...(bearer === undefined ? {} : { Authorization: `Bearer ${bearer}` }),
    ...(key === undefined ? {} : { 'X-API-Key': key }),
  };
  return fetchIntrospection(options.url ?? '', { headers, fetch: io.fetch });
}

async function readIfThere(io: SchemaIo, path: string): Promise<string | undefined> {
  try {
    return await io.readText(path);
  } catch {
    return undefined;
  }
}

const FAILED = 'zephyrex-schema failed.';

/** Runs the command; its exit status (0 done, 1 failed or stale, 2 a usage error). */
export async function main(args: readonly string[], io: SchemaIo): Promise<number> {
  let options: Options;
  try {
    options = parseArgs(args);
  } catch (error) {
    io.error(error instanceof Error ? error.message : FAILED);
    io.error(USAGE);
    return 2;
  }
  try {
    const schema = await readSchema(options, io);
    const generated = generateZodModule(schema, {
      scalars: { ...DEFAULT_SCALARS, ...options.scalars },
      // The saved copy, when there is one: a later --check --from that copy then reads the same header.
      // Never the URL: the module is committed, and an address can hold a user name, password or query.
      source: options.save ?? options.from ?? 'a running server',
    });
    if (options.check) {
      if ((await readIfThere(io, options.out)) !== generated) {
        io.error(`${options.out} is out of date with the schema: run zephyrex-schema again without --check.`);
        return 1;
      }
      io.log(`${options.out} matches the schema.`);
      return 0;
    }
    if (options.save !== undefined) {
      await io.writeText(options.save, `${JSON.stringify({ __schema: schema }, null, 2)}\n`);
      io.log(`Saved the schema to ${options.save}.`);
    }
    await io.writeText(options.out, generated);
    io.log(`Wrote ${options.out}.`);
    return 0;
  } catch (error) {
    io.error(error instanceof Error ? error.message : FAILED);
    return error instanceof UsageError ? 2 : 1;
  }
}
