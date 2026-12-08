// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { ApiError, parseErrorResponse } from './errors';

const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_BAD_GATEWAY = 502;

describe('parseErrorResponse', () => {
  it('reads the error envelope', async () => {
    const response = new Response(JSON.stringify({ detail: 'Token expired', code: 'auth.expired' }), {
      status: HTTP_UNAUTHORIZED,
      statusText: 'Unauthorized',
    });
    const error = await parseErrorResponse(response, 'c-1');
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe('Token expired');
    expect(error.code).toBe('auth.expired');
    expect(error.correlationId).toBe('c-1');
    expect(error.isUnauthorized()).toBe(true);
  });

  it('keeps a structured detail, and falls back to the status text when there is none', async () => {
    const structured = await parseErrorResponse(
      new Response(JSON.stringify({ detail: { field: 'email' } }), { status: HTTP_UNAUTHORIZED }),
    );
    expect(structured.detail).toEqual({ field: 'email' });
    const bare = await parseErrorResponse(
      new Response(JSON.stringify({ unrelated: true }), { status: HTTP_UNAUTHORIZED, statusText: 'Unauthorized' }),
    );
    expect(bare.detail).toBe('Unauthorized');
  });

  it("reads a refused write's message, code and fields from its detail", async () => {
    const clash = await parseErrorResponse(
      new Response(JSON.stringify({ detail: { message: 'Name is taken', code: 'conflict', fields: ['name'] } }), {
        status: HTTP_CONFLICT,
      }),
    );
    expect(clash).toMatchObject({ message: 'Name is taken', code: 'conflict', fields: ['name'], status: HTTP_CONFLICT });
    const unnamed = await parseErrorResponse(
      new Response(JSON.stringify({ detail: { message: 'Bad reference', code: 'invalid_reference' } }), {
        status: HTTP_UNPROCESSABLE,
      }),
    );
    expect(unnamed).toMatchObject({ message: 'Bad reference', code: 'invalid_reference', fields: [] });
  });

  it("reads a refused filter's error as its message, keeping the operators it takes in the detail", async () => {
    const detail = { error: 'tags cannot be filtered by eq', invalid_fields: ['tags'], valid_operators: [] };
    const refused = await parseErrorResponse(new Response(JSON.stringify({ detail }), { status: HTTP_UNPROCESSABLE }));
    expect(refused).toMatchObject({ message: 'tags cannot be filtered by eq', status: HTTP_UNPROCESSABLE, detail });
  });

  it('reads a bare JSON string body as the detail', async () => {
    const refused = await parseErrorResponse(
      new Response(JSON.stringify('include_deleted is for ROOT only'), { status: HTTP_FORBIDDEN, statusText: 'Forbidden' }),
    );
    expect(refused).toMatchObject({ message: 'include_deleted is for ROOT only', code: undefined, fields: [] });
  });

  it('uses a plain-text body as the detail', async () => {
    const error = await parseErrorResponse(new Response('upstream down', { status: HTTP_BAD_GATEWAY }));
    expect(error.detail).toBe('upstream down');
    expect(error.isServerError()).toBe(true);
  });

  it('reads Retry-After in seconds, ignoring a date or junk', async () => {
    const limited = await parseErrorResponse(
      new Response('{}', { status: HTTP_TOO_MANY_REQUESTS, headers: { 'retry-after': '12' } }),
    );
    expect(limited.retryAfter).toBe(12);
    expect(limited.isRateLimited()).toBe(true);
    const junk = await parseErrorResponse(
      new Response('{}', { status: HTTP_TOO_MANY_REQUESTS, headers: { 'retry-after': 'later' } }),
    );
    expect(junk.retryAfter).toBeUndefined();
  });
});
