// SPDX-License-Identifier: AGPL-3.0-or-later
// Static zod models from the server's GraphQL schema (CFOld#8): one schema and one inferred type
// per enum, object, interface, input and union, written as a TypeScript module an app commits, so
// a production build needs no running server. Root operation types are left out: their fields are
// operations, not data.
//
// A field whose type leads to another object is a getter with its zod type spelled out, so types
// that name each other (a team's members, a member's team) need no declaration order and still
// infer. A nullable output field is `z.nullable`; a nullable input field may also be left out.
import { assertGraphQLNames, type IntrospectionSchema, type NamedType, type TypeRef } from './introspection';

/** The zod types a GraphQL scalar can become. */
export const SCALAR_KINDS = ['string', 'number', 'integer', 'boolean', 'date', 'datetime', 'uuid', 'json', 'file'] as const;
export type ScalarKind = (typeof SCALAR_KINDS)[number];

const SCALAR_EXPRESSIONS: Readonly<Record<ScalarKind, string>> = {
  string: 'z.string()',
  number: 'z.number()',
  integer: 'z.int()',
  boolean: 'z.boolean()',
  date: 'z.iso.date()',
  datetime: 'z.iso.datetime({ offset: true, local: true })',
  uuid: 'z.uuid()',
  json: 'z.json()',
  file: 'z.file()',
};

/**
 * GraphQL's own scalars, Strawberry's, and the Zephyrex server's (pydantic2/strawberry/scalars.py).
 * Long is a 64-bit integer, past a JS number's safe range, so it is any number. AnyScalar,
 * DictScalar and ListScalar are served as text (JSON text, or an enum's name).
 */
export const DEFAULT_SCALARS: Readonly<Record<string, ScalarKind>> = {
  String: 'string',
  ID: 'string',
  Int: 'integer',
  Float: 'number',
  Boolean: 'boolean',
  Long: 'number',
  DateTime: 'datetime',
  DateTimeScalar: 'datetime',
  Date: 'date',
  DateScalar: 'date',
  UUID: 'uuid',
  JSON: 'json',
  Decimal: 'string',
  Upload: 'file',
  AnyScalar: 'string',
  DictScalar: 'string',
  ListScalar: 'string',
};

export interface GenerateOptions {
  /** More scalars, or other zod types for the default ones. */
  scalars?: Readonly<Partial<Record<string, ScalarKind>>>;
  /** Where the schema came from, named in the module's header: a file, never an address. */
  source?: string;
}

/** A field type in zod: its expression, and its zod type when it leads to an object. */
interface Built {
  expression: string;
  zodType: string | undefined;
}

const OBJECT_KINDS = new Set(['OBJECT', 'INTERFACE', 'INPUT_OBJECT', 'UNION']);

const schemaName = (name: string): string => `${name}Schema`;

/** A JSDoc comment, or nothing when there is no description. */
function doc(description: string | null | undefined, indent: string): string {
  const text = (description ?? '').trim();
  if (text === '') {
    return '';
  }
  const lines = text.replaceAll('*/', '*\\/').split('\n');
  if (lines.length === 1) {
    return `${indent}/** ${lines[0] ?? ''} */\n`;
  }
  return `${indent}/**\n${lines.map((line) => `${indent} * ${line}`.trimEnd()).join('\n')}\n${indent} */\n`;
}

const quote = (value: string): string => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;

/** The type a list or non-null wrapper holds. */
function inner(ref: TypeRef): TypeRef {
  if (ref.ofType === undefined || ref.ofType === null) {
    throw new Error(`A ${ref.kind} type names no type inside it: the introspection answer is cut short.`);
  }
  return ref.ofType;
}

class ModuleWriter {
  private readonly kinds: ReadonlyMap<string, string>;
  private readonly scalars: Readonly<Partial<Record<string, ScalarKind>>>;

  constructor(types: readonly NamedType[], scalars: Readonly<Partial<Record<string, ScalarKind>>>) {
    this.kinds = new Map(types.map((type) => [type.name, type.kind]));
    this.scalars = scalars;
  }

  /** A type without its outer non-null: lists and named types. */
  private core(ref: TypeRef, input: boolean): Built {
    if (ref.kind === 'LIST') {
      const item = this.field(inner(ref), input);
      return {
        expression: `z.array(${item.expression})`,
        zodType: item.zodType === undefined ? undefined : `z.ZodArray<${item.zodType}>`,
      };
    }
    const name = ref.name ?? '';
    const kind = this.kinds.get(name);
    if (kind === 'SCALAR' || kind === undefined) {
      const scalar = this.scalars[name];
      if (scalar === undefined) {
        throw new Error(`No zod type for the scalar ${name}.`);
      }
      return { expression: SCALAR_EXPRESSIONS[scalar], zodType: undefined };
    }
    const schema = schemaName(name);
    return { expression: schema, zodType: OBJECT_KINDS.has(kind) ? `typeof ${schema}` : undefined };
  }

  /** A field's whole type: non-null, or nullable (and, for input, optional). */
  field(ref: TypeRef, input: boolean): Built {
    if (ref.kind === 'NON_NULL') {
      return this.core(inner(ref), input);
    }
    const built = this.core(ref, input);
    if (input) {
      return {
        expression: `z.optional(z.nullable(${built.expression}))`,
        zodType: built.zodType === undefined ? undefined : `z.ZodOptional<z.ZodNullable<${built.zodType}>>`,
      };
    }
    return {
      expression: `z.nullable(${built.expression})`,
      zodType: built.zodType === undefined ? undefined : `z.ZodNullable<${built.zodType}>`,
    };
  }
}

const inferred = (name: string): string => `export type ${name} = z.infer<typeof ${schemaName(name)}>;\n`;

function enumModule(type: NamedType): string {
  const values = (type.enumValues ?? []).map((value) => quote(value.name)).join(', ');
  return `${doc(type.description, '')}export const ${schemaName(type.name)} = z.enum([${values}]);\n${inferred(type.name)}`;
}

function objectModule(type: NamedType, writer: ModuleWriter): string {
  const input = type.kind === 'INPUT_OBJECT';
  const fields = (input ? type.inputFields : type.fields) ?? [];
  const lines = fields.map((field) => {
    const built = writer.field(field.type, input);
    const comment = doc(field.description, '  ');
    if (built.zodType === undefined) {
      return `${comment}  ${field.name}: ${built.expression},`;
    }
    return `${comment}  get ${field.name}(): ${built.zodType} {\n    return ${built.expression};\n  },`;
  });
  const body = lines.length === 0 ? '{}' : `{\n${lines.join('\n')}\n}`;
  return `${doc(type.description, '')}export const ${schemaName(type.name)} = z.object(${body});\n${inferred(type.name)}`;
}

function unionModule(type: NamedType): string {
  const members = (type.possibleTypes ?? [])
    .map((member) => member.name)
    .sort()
    .map(schemaName);
  return `${doc(type.description, '')}export const ${schemaName(type.name)} = z.union([${members.join(', ')}]);\n${inferred(type.name)}`;
}

const byName = (a: NamedType, b: NamedType): number => (a.name < b.name ? -1 : Number(a.name > b.name));

/** The scalars the schema uses that have no zod type. */
export function unmappedScalars(
  schema: IntrospectionSchema,
  scalars: Readonly<Partial<Record<string, ScalarKind>>> = DEFAULT_SCALARS,
): string[] {
  return schema.types
    .filter((type) => type.kind === 'SCALAR' && !type.name.startsWith('__') && scalars[type.name] === undefined)
    .map((type) => type.name)
    .sort();
}

/** The TypeScript module of zod models for a schema. The same schema always gives the same text. */
export function generateZodModule(schema: IntrospectionSchema, options: GenerateOptions = {}): string {
  // Checked here too: a caller may hand over a schema it did not read with parseIntrospection.
  assertGraphQLNames(schema);
  const scalars = { ...DEFAULT_SCALARS, ...options.scalars };
  const missing = unmappedScalars(schema, scalars);
  if (missing.length > 0) {
    throw new Error(
      `No zod type for the scalar${missing.length === 1 ? '' : 's'} ${missing.join(', ')}: ` +
        `name each with --scalar <Name>=<${SCALAR_KINDS.join('|')}>.`,
    );
  }
  const roots = new Set(
    [schema.queryType, schema.mutationType, schema.subscriptionType].flatMap((root) => (root ? [root.name] : [])),
  );
  const named = schema.types.filter((type) => !type.name.startsWith('__') && !roots.has(type.name)).sort(byName);
  const writer = new ModuleWriter(named, scalars);
  const of = (...kinds: string[]): NamedType[] => named.filter((type) => kinds.includes(type.kind));
  const sections = [
    ...of('ENUM').map(enumModule),
    ...of('OBJECT', 'INTERFACE', 'INPUT_OBJECT').map((type) => objectModule(type, writer)),
    // After the objects: a union names its members as it is made.
    ...of('UNION').map(unionModule),
  ];
  // One comment line: a line break in the source would end the comment and start code.
  const from = options.source === undefined ? '' : ` from ${options.source.replaceAll(/[\r\n\u2028\u2029]/gu, ' ')}`;
  const header = `// Generated by zephyrex-schema${from}. Do not edit: run zephyrex-schema again.\nimport { z } from 'zod';\n`;
  return [header, ...sections].join('\n');
}
