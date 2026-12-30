// SPDX-License-Identifier: AGPL-3.0-or-later
// The module zephyrex-schema writes, as an app gets it (CFOld#8): strict TypeScript accepts it and
// infers real types from it, types that name each other included, and its schemas parse what the
// server sends. The generator's own tests (packages/zephyrex/src/lib/schema) check its text; this one
// compiles and runs that text, here because the workspace root has the TypeScript compiler.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { generateZodModule } from '../packages/zephyrex/src/lib/schema/gqlToZod';
import { parseIntrospection } from '../packages/zephyrex/src/lib/schema/introspection';

// Beside the fixture, so `zod` resolves from zephyrex's own dependencies, as in an app.
const DIR = fileURLToPath(new URL('../packages/zephyrex/src/lib/schema/', import.meta.url));
const fixture = z.json().parse(JSON.parse(readFileSync(`${DIR}schema.fixture.json`, 'utf8')));
const generated = generateZodModule(parseIntrospection(fixture), { source: 'schema.json' });

const USES = `
import type { Member, Role, SearchResult, Team, TeamInput } from './schema.generated';

type IsAny<T> = 0 extends 1 & T ? true : false;
export const roleIsTyped: IsAny<Role> = false;
export const teamIsTyped: IsAny<Team> = false;
export const memberIsTyped: IsAny<Member> = false;
export const roles: Role[] = ['OWNER', 'MEMBER'];
export const teammate = (member: Member): string => member.team.members[0]?.team.name ?? '';
export const ownerRole = (team: Team): Role | undefined => team.owner?.role;
export const size = (team: Team): number | null => team.size;
export const input: TeamInput = { name: 'Ops' };
export const label = (found: SearchResult): string => ('name' in found ? found.name : found.role);
`;

/** TypeScript's complaints about files placed in DIR, under strict options. */
function diagnostics(files: Readonly<Record<string, string>>): string[] {
  const texts = new Map(Object.entries(files).map(([name, text]) => [`${DIR}${name}`, text]));
  const options: ts.CompilerOptions = {
    strict: true,
    noUncheckedIndexedAccess: true,
    exactOptionalPropertyTypes: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    types: [],
  };
  const base = ts.createCompilerHost(options);
  const host: ts.CompilerHost = {
    ...base,
    fileExists: (name) => texts.has(name) || base.fileExists(name),
    readFile: (name) => texts.get(name) ?? base.readFile(name),
    getSourceFile: (name, language, onError) => {
      const text = texts.get(name);
      return text === undefined ? base.getSourceFile(name, language, onError) : ts.createSourceFile(name, text, language);
    },
  };
  const program = ts.createProgram([...texts.keys()], options, host);
  return ts
    .getPreEmitDiagnostics(program)
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
}

/** The generated module's schemas, run with this workspace's zod. */
function load(): ReadonlyMap<string, z.ZodType> {
  const js = ts.transpileModule(generated, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exported: Record<string, z.ZodType> = {};
  runInNewContext(js, { require: () => ({ z }), exports: exported });
  return new Map(Object.entries(exported));
}

const schemas = load();

function schemaOf(name: string): z.ZodType {
  const schema = schemas.get(name);
  if (schema === undefined) {
    throw new Error(`The module exports no ${name}.`);
  }
  return schema;
}

const team = {
  id: 'team-1',
  name: 'Ops',
  size: null,
  createdAt: '2026-12-30T15:00:00.123456',
  owner: null,
  members: [],
};
const member = { id: '0f8fad5b-d9cb-469f-a165-70867728950e', role: 'OWNER', team, tags: ['on call', null] };

describe('the module zephyrex-schema writes', () => {
  it('compiles under strict TypeScript, with real types for objects that name each other', () => {
    expect(diagnostics({ 'schema.generated.ts': generated, 'uses.ts': USES })).toEqual([]);
  }, 60_000);

  it('is caught by TypeScript when an app misuses it', () => {
    const misuse = `import type { Role, TeamInput } from './schema.generated';
export const role: Role = 'GUEST';
export const input: TeamInput = { role: 'OWNER' };
`;
    expect(diagnostics({ 'schema.generated.ts': generated, 'misuse.ts': misuse })).toHaveLength(2);
  }, 60_000);

  it('parses what the server sends, through the getters, and refuses what it would not send', () => {
    const teamSchema = schemaOf('TeamSchema');
    expect(schemaOf('MemberSchema').parse(member)).toEqual(member);
    const withMember = { ...team, owner: member, members: [member], size: 2 ** 40, createdAt: '2026-12-30T15:00:00+00:00' };
    expect(teamSchema.parse(withMember)).toEqual(withMember);
    expect(teamSchema.safeParse({ ...team, members: [{ ...member, role: 'GUEST' }] }).success).toBe(false);
    expect(teamSchema.safeParse({ ...team, createdAt: 'yesterday' }).success).toBe(false);
    expect(schemaOf('MemberSchema').safeParse({ ...member, id: 'not-a-uuid' }).success).toBe(false);
  });

  it('lets an input leave out what is nullable, and takes either member of a union', () => {
    expect(schemaOf('TeamInputSchema').parse({ name: 'Ops' })).toEqual({ name: 'Ops' });
    expect(schemaOf('TeamInputSchema').safeParse({ role: 'OWNER' }).success).toBe(false);
    expect(schemaOf('SearchResultSchema').parse(team)).toEqual(team);
    expect(schemaOf('SearchResultSchema').parse(member)).toEqual(member);
  });
});

// The command an app gets: the bin over the compiled package (the gate compiles dist/ before tests).
describe('the zephyrex-schema command', () => {
  const BIN = fileURLToPath(new URL('../packages/zephyrex/bin/zephyrex-schema.mjs', import.meta.url));
  const FIXTURE = `${DIR}schema.fixture.json`;

  function run(args: string[]): { status: number | null; output: string } {
    const result = spawnSync(process.execPath, [BIN, ...args], { encoding: 'utf8' });
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  }

  it('writes the module from a saved schema, then finds it current, then finds it stale', () => {
    const work = mkdtempSync(join(tmpdir(), 'zephyrex-schema-'));
    try {
      const out = join(work, 'src', 'schema.generated.ts');
      const written = run(['--from', FIXTURE, '--out', out]);
      expect(written).toEqual({ status: 0, output: `Wrote ${out}.\n` });
      expect(readFileSync(out, 'utf8')).toBe(generateZodModule(parseIntrospection(fixture), { source: FIXTURE }));

      expect(run(['--from', FIXTURE, '--out', out, '--check'])).toEqual({
        status: 0,
        output: `${out} matches the schema.\n`,
      });

      writeFileSync(out, '// an older schema\n');
      expect(run(['--from', FIXTURE, '--out', out, '--check']).status).toBe(1);
      expect(run(['--out', out]).status).toBe(2);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }, 60_000);
});
