// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  assertGraphQLNames,
  fetchIntrospection,
  INTROSPECTION_QUERY,
  type IntrospectionSchema,
  type NamedType,
  parseIntrospection,
} from './introspection';

// Literal paths, from the package (its own runs) or the workspace root (the gate's).
const fixtureText = existsSync('src/lib/schema/schema.fixture.json')
  ? readFileSync('src/lib/schema/schema.fixture.json', 'utf8')
  : readFileSync('packages/zephyrex/src/lib/schema/schema.fixture.json', 'utf8');
const fixture = z.json().parse(JSON.parse(fixtureText));
/** The fixture's __schema as plain JSON, to change one field of. */
const { __schema: savedSchema } = z.object({ __schema: z.record(z.string(), z.json()) }).parse(fixture);
const GRAPHQL_URL = 'http://localhost:1996/graphql';
const OK = 200;
const UNAUTHORIZED = 401;

function answering(status: number, body: string): typeof fetch {
  return vi.fn<typeof fetch>(async () => Promise.resolve(new Response(body, { status })));
}

describe('parseIntrospection', () => {
  it('reads a saved copy and a whole answer alike', () => {
    const saved = parseIntrospection(fixture);
    expect(saved.queryType?.name).toBe('Query');
    expect(parseIntrospection({ data: fixture })).toEqual(saved);
  });

  it('says why when the server refused, and that introspection is answered only in development', () => {
    expect(() =>
      parseIntrospection({ data: null, errors: [{ message: 'GraphQL introspection has been disabled' }] }),
    ).toThrow(
      'The server refused to describe its schema: GraphQL introspection has been disabled. ' +
        'It answers introspection only in development (GRAPHQL_DEV_TOOLS); in production, read a saved copy.',
    );
  });

  it('refuses what is not a schema', () => {
    const notASchema = 'This is not a GraphQL schema: expected an introspection answer with a __schema.';
    expect(() => parseIntrospection({ teams: [] })).toThrow(notASchema);
    expect(() => parseIntrospection({ data: null })).toThrow(notASchema);
    expect(() => parseIntrospection([])).toThrow(notASchema);
  });
});

const CODE = 'X = run(); //';
const refusal = `Refused the schema: ${JSON.stringify(CODE)} is not a GraphQL name`;

/** The fixture with one named type changed. */
function changing(name: string, change: (type: NamedType) => NamedType): IntrospectionSchema {
  const schema = parseIntrospection(fixture);
  return { ...schema, types: schema.types.map((type) => (type.name === name ? change(type) : type)) };
}

describe('assertGraphQLNames', () => {
  it('passes a schema whose names are all GraphQL names', () => {
    const schema = parseIntrospection(fixture);
    expect(assertGraphQLNames(schema)).toBe(schema);
  });

  it.each<[string, () => IntrospectionSchema]>([
    ['a type', (): IntrospectionSchema => changing('Role', (type) => ({ ...type, name: CODE }))],
    [
      'a field',
      (): IntrospectionSchema =>
        changing('Team', (type) => ({ ...type, fields: [{ name: CODE, type: { kind: 'SCALAR', name: 'ID' } }] })),
    ],
    [
      'an input field',
      (): IntrospectionSchema =>
        changing('TeamInput', (type) => ({ ...type, inputFields: [{ name: CODE, type: { kind: 'SCALAR', name: 'ID' } }] })),
    ],
    [
      'the type a field names, inside its wrappers',
      (): IntrospectionSchema =>
        changing('Team', (type) => ({
          ...type,
          fields: [
            { name: 'id', type: { kind: 'NON_NULL', ofType: { kind: 'LIST', ofType: { kind: 'OBJECT', name: CODE } } } },
          ],
        })),
    ],
    ['an enum value', (): IntrospectionSchema => changing('Role', (type) => ({ ...type, enumValues: [{ name: CODE }] }))],
    [
      'a union member',
      (): IntrospectionSchema => changing('SearchResult', (type) => ({ ...type, possibleTypes: [{ name: CODE }] })),
    ],
    ['a root', (): IntrospectionSchema => ({ ...parseIntrospection(fixture), queryType: { name: CODE } })],
  ])('refuses %s that is not a GraphQL name, and names it', (_place, schema) => {
    expect(() => assertGraphQLNames(schema())).toThrow(refusal);
  });

  it('refuses such a name while reading the schema, before anything is written', () => {
    const named = { __schema: { ...savedSchema, queryType: { name: '1Query' } } };
    expect(() => parseIntrospection(named)).toThrow('Refused the schema: "1Query" is not a GraphQL name');
    expect(() => parseIntrospection({ data: named })).toThrow('Refused the schema: "1Query" is not a GraphQL name');
  });
});

describe('fetchIntrospection', () => {
  it('posts the introspection query with the headers it is given', async () => {
    const send = answering(OK, JSON.stringify({ data: fixture }));
    const schema = await fetchIntrospection(GRAPHQL_URL, { fetch: send, headers: { 'X-API-Key': 'key-from-env' } });
    expect(schema.types.map((type) => type.name)).toContain('Team');
    const [url, init] = vi.mocked(send).mock.lastCall ?? [];
    expect(url).toBe(GRAPHQL_URL);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-API-Key': 'key-from-env',
    });
    expect(init?.body).toBe(JSON.stringify({ query: INTROSPECTION_QUERY, operationName: 'ZephyrexSchema' }));
  });

  it('names the status, and the errors the server gave with it', async () => {
    await expect(
      fetchIntrospection(GRAPHQL_URL, {
        fetch: answering(UNAUTHORIZED, JSON.stringify({ errors: [{ message: 'Sign in' }] })),
      }),
    ).rejects.toThrow(`${GRAPHQL_URL} answered 401: Sign in.`);
    await expect(
      fetchIntrospection(GRAPHQL_URL, { fetch: answering(UNAUTHORIZED, JSON.stringify({ detail: 'Not authenticated' })) }),
    ).rejects.toThrow(`${GRAPHQL_URL} answered 401.`);
  });

  it('says when the answer is not JSON at all', async () => {
    await expect(fetchIntrospection(GRAPHQL_URL, { fetch: answering(OK, '<html></html>') })).rejects.toThrow(
      `${GRAPHQL_URL} answered 200, not JSON: is it the server's GraphQL URL?`,
    );
  });
});
