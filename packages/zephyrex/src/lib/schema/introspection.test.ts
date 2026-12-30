// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest';
import { fetchIntrospection, INTROSPECTION_QUERY, parseIntrospection } from './introspection';
import fixture from './schema.fixture.json';

const GRAPHQL_URL = 'http://localhost:1996/graphql';
const OK = 200;
const UNAUTHORIZED = 401;

function answering(status: number, body: string): typeof fetch {
  return vi.fn<typeof fetch>(() => Promise.resolve(new Response(body, { status })));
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
