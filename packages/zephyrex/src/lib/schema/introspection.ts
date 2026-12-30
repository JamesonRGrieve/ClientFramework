// SPDX-License-Identifier: AGPL-3.0-or-later
// The GraphQL schema as the server describes it: the introspection query, the shape of its answer,
// and the request that asks a running server for it. The server answers introspection only in
// development (GRAPHQL_DEV_TOOLS); a production build reads a saved copy instead.
import { z } from 'zod';
import type { JsonValue } from '../zephyrex/client';

/** Every named type with its fields, input fields, enum values and union members. */
export const INTROSPECTION_QUERY = `query ZephyrexSchema {
  __schema {
    queryType { name }
    mutationType { name }
    subscriptionType { name }
    types {
      kind
      name
      description
      fields(includeDeprecated: true) { name description type { ...TypeRef } }
      inputFields { name description type { ...TypeRef } }
      enumValues(includeDeprecated: true) { name }
      possibleTypes { name }
    }
  }
}

fragment TypeRef on __Type {
  kind
  name
  ofType { kind name ofType { kind name ofType { kind name ofType { kind name ofType { kind name ofType { kind name ofType { kind name } } } } } } }
}
`;

const KindSchema = z.enum(['SCALAR', 'OBJECT', 'INTERFACE', 'UNION', 'ENUM', 'INPUT_OBJECT', 'LIST', 'NON_NULL']);

/** A field's type: a named type, or a list or non-null wrapper around one. */
export interface TypeRef {
  kind: z.infer<typeof KindSchema>;
  name?: string | null | undefined;
  ofType?: TypeRef | null | undefined;
}

const TypeRefSchema: z.ZodType<TypeRef> = z.object({
  kind: KindSchema,
  name: z.string().nullish(),
  ofType: z.lazy(() => TypeRefSchema).nullish(),
});

const FieldSchema = z.object({ name: z.string(), description: z.string().nullish(), type: TypeRefSchema });
const NameSchema = z.object({ name: z.string() });

const NamedTypeSchema = z.object({
  kind: KindSchema,
  name: z.string(),
  description: z.string().nullish(),
  fields: z.array(FieldSchema).nullish(),
  inputFields: z.array(FieldSchema).nullish(),
  enumValues: z.array(NameSchema).nullish(),
  possibleTypes: z.array(NameSchema).nullish(),
});

const SchemaSchema = z.object({
  queryType: NameSchema.nullish(),
  mutationType: NameSchema.nullish(),
  subscriptionType: NameSchema.nullish(),
  types: z.array(NamedTypeSchema),
});

/** The `__schema` an introspection query answers. */
export type IntrospectionSchema = z.infer<typeof SchemaSchema>;
/** One named type of the schema. */
export type NamedType = z.infer<typeof NamedTypeSchema>;

const SavedSchema = z.object({ __schema: SchemaSchema });
const AnswerSchema = z.object({
  data: SavedSchema.nullish(),
  errors: z.array(z.object({ message: z.string() })).nullish(),
});

const NOT_A_SCHEMA = 'This is not a GraphQL schema: expected an introspection answer with a __schema.';

/** GraphQL's name grammar: every name the module writes as code must match it. */
const GRAPHQL_NAME = /^[_A-Za-z]\w*$/;

function checkName(name: string | null | undefined): void {
  if (name !== undefined && name !== null && !GRAPHQL_NAME.test(name)) {
    throw new Error(
      `Refused the schema: ${JSON.stringify(name)} is not a GraphQL name (a letter or _, then letters, digits or _). ` +
        'Nothing was written.',
    );
  }
}

function checkTypeRef(ref: TypeRef): void {
  checkName(ref.name);
  if (ref.ofType !== undefined && ref.ofType !== null) {
    checkTypeRef(ref.ofType);
  }
}

/**
 * Throws, naming the first offender, unless every name in the schema is a GraphQL name: the roots,
 * types, fields and input fields (and the types they name), enum values and union members. The
 * module writes these names as code, so a server that answered `X = run(); //` would otherwise put
 * code into every app that generates from it.
 */
export function assertGraphQLNames(schema: IntrospectionSchema): IntrospectionSchema {
  for (const root of [schema.queryType, schema.mutationType, schema.subscriptionType]) {
    checkName(root?.name);
  }
  for (const type of schema.types) {
    checkName(type.name);
    for (const field of [...(type.fields ?? []), ...(type.inputFields ?? [])]) {
      checkName(field.name);
      checkTypeRef(field.type);
    }
    for (const named of [...(type.enumValues ?? []), ...(type.possibleTypes ?? [])]) {
      checkName(named.name);
    }
  }
  return schema;
}

/** The schema from a saved copy (`{ "__schema": … }`) or a whole answer (`{ "data": { "__schema": … } }`). */
export function parseIntrospection(json: JsonValue): IntrospectionSchema {
  const saved = SavedSchema.safeParse(json);
  if (saved.success) {
    const { __schema: schema } = saved.data;
    return assertGraphQLNames(schema);
  }
  const answer = AnswerSchema.safeParse(json);
  if (!answer.success) {
    throw new Error(NOT_A_SCHEMA);
  }
  if (answer.data.data) {
    const { __schema: schema } = answer.data.data;
    return assertGraphQLNames(schema);
  }
  const messages = (answer.data.errors ?? []).map((error) => error.message);
  if (messages.length === 0) {
    throw new Error(NOT_A_SCHEMA);
  }
  throw new Error(
    `The server refused to describe its schema: ${messages.join('; ')}. ` +
      'It answers introspection only in development (GRAPHQL_DEV_TOOLS); in production, read a saved copy.',
  );
}

interface FetchIntrospectionOptions {
  /** Extra request headers, such as Authorization or X-API-Key. */
  headers?: Readonly<Record<string, string>>;
  fetch?: typeof fetch;
}

/** Asks a running server for its schema at its GraphQL URL. */
export async function fetchIntrospection(
  url: string,
  options: FetchIntrospectionOptions = {},
): Promise<IntrospectionSchema> {
  const send = options.fetch ?? fetch;
  const response = await send(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...options.headers },
    body: JSON.stringify({ query: INTROSPECTION_QUERY, operationName: 'ZephyrexSchema' }),
  });
  const text = await response.text();
  let json: JsonValue;
  try {
    json = z.json().parse(JSON.parse(text));
  } catch {
    throw new Error(`${url} answered ${response.status}, not JSON: is it the server's GraphQL URL?`);
  }
  if (!response.ok) {
    const answer = AnswerSchema.safeParse(json);
    const messages = answer.success ? (answer.data.errors ?? []).map((error) => error.message) : [];
    throw new Error(`${url} answered ${response.status}${messages.length > 0 ? `: ${messages.join('; ')}` : ''}.`);
  }
  return parseIntrospection(json);
}
