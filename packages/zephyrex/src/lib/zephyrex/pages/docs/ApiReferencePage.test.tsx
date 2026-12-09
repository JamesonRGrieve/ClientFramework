// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiReferencePage } from './ApiReferencePage';
import { TestWrapper, testConfig } from '@/testing/TestWrapper';

const PRIVATE = 'This server doesn’t publish its REST reference.';
const UNCHECKED = 'Whether this server publishes its REST reference could not be checked.';
const LINK = 'REST API Documentation';

/** A request that never settles. */
const unanswered = (): Promise<Response> =>
  new Promise<Response>(() => {
    // Never resolves or rejects: the check stays out.
  });

const renderPage = (): ReturnType<typeof render> =>
  render(
    <TestWrapper>
      <ApiReferencePage />
    </TestWrapper>,
  );

describe('ApiReferencePage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks whether the server publishes its OpenAPI document, with a HEAD request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const view = renderPage();
    await view.findByRole('link', { name: LINK });
    expect(fetchMock).toHaveBeenCalledWith(`${testConfig.server.baseUrl}/openapi.json`, { method: 'HEAD' });
  });

  it('links to the server’s REST reference when it publishes one', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 200 })));
    const view = renderPage();
    expect(view.getByRole('heading', { level: 1, name: 'API reference' })).toBeInTheDocument();
    expect(await view.findByRole('link', { name: LINK })).toHaveAttribute('href', `${testConfig.server.baseUrl}/redoc`);
  });

  it('says nothing about the reference while the check is still out', () => {
    // A request that never answers: the page has its heading and no verdict either way.
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(unanswered()));
    const view = renderPage();
    expect(view.getByRole('heading', { level: 1, name: 'API reference' })).toBeInTheDocument();
    expect(view.queryByRole('link', { name: LINK })).toBeNull();
    expect(view.queryByText(PRIVATE)).toBeNull();
    expect(view.queryByText(UNCHECKED)).toBeNull();
  });

  it('says so, and links nowhere, when the server keeps its reference private', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    const view = renderPage();
    expect(await view.findByText(PRIVATE)).toBeInTheDocument();
    expect(view.queryByRole('link', { name: LINK })).toBeNull();
  });

  it('says it could not check, rather than that the reference is private, when the server does not answer', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const view = renderPage();
    expect(await view.findByText(UNCHECKED)).toBeInTheDocument();
    expect(view.queryByText(PRIVATE)).toBeNull();
  });
});
