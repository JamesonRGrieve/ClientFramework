// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ROOT_PROVIDER_STATUS_PATH,
  type RootProviderStatusOptions,
  type RootProviderStatusResponse,
} from '../useRootProviderStatus';
import { RootProviderStatus } from './RootProviderStatus';
import { TestWrapper } from '@/testing/TestWrapper';
import { withSession } from '@/testing/session';

// These hooks read what a session protects: a signed-out page asks nothing (signedOut.test).
let signOut: () => void = () => undefined;
beforeEach(() => {
  signOut = withSession();
});
afterEach(() => {
  signOut();
});

const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const SECRET_VAULT = 'secret_vault';
const NOT_CONFIGURED = 'Not configured';

type FetchUrl = (url: string) => Promise<Response>;

const serve = (
  status: number,
  body: RootProviderStatusResponse | { detail: string },
): ReturnType<typeof vi.fn<FetchUrl>> => {
  const fetchMock = vi.fn<FetchUrl>(async (url) =>
    Promise.resolve(
      url.includes(ROOT_PROVIDER_STATUS_PATH)
        ? new Response(JSON.stringify(body), { status })
        : new Response('{}', { status: HTTP_OK }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

const renderStatus = (options: RootProviderStatusOptions = {}): ReturnType<typeof render> =>
  render(
    <TestWrapper>
      <RootProviderStatus {...options} />
    </TestWrapper>,
  );

const status: RootProviderStatusResponse = {
  providers: [
    {
      provider: 'openai',
      extension: 'ai_agents',
      configured: true,
      settings: [
        { key: 'OPENAI_API_KEY', secret: true, set: true, value: null },
        { key: 'OPENAI_BASE_URL', secret: false, set: true, value: 'https://api.openai.com' },
      ],
      health: null,
    },
    {
      provider: 'smtp',
      extension: 'email',
      configured: false,
      settings: [{ key: 'SMTP_HOST', secret: false, set: false, value: null }],
      health: null,
    },
  ],
};

const vaultStatus: RootProviderStatusResponse = {
  providers: [
    {
      provider: 'openbao',
      extension: SECRET_VAULT,
      configured: true,
      settings: [
        { key: 'OPENBAO_ADDR', secret: false, set: true, value: 'https://vault.example.com' },
        { key: 'OPENBAO_TOKEN', secret: true, set: true, value: null },
      ],
      health: { status: 'degraded', detail: 'sealed standby' },
    },
    {
      provider: 'env',
      extension: SECRET_VAULT,
      configured: true,
      settings: [],
      health: { status: 'ok', detail: '' },
    },
  ],
};

describe('RootProviderStatus', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows each provider’s configuration, never a secret’s value', async () => {
    serve(HTTP_OK, status);
    const view = renderStatus();
    const openai = await view.findByRole('table', { name: 'openai settings' });
    expect([...openai.querySelectorAll('tbody tr')].map((row) => row.textContent)).toEqual([
      'OPENAI_API_KEYSet (secret)',
      'OPENAI_BASE_URLhttps://api.openai.com',
    ]);
    expect(view.getByText('Configured')).toBeInTheDocument();
    expect(view.getByText(NOT_CONFIGURED)).toBeInTheDocument();
    expect(view.getByRole('table', { name: 'smtp settings' })).toHaveTextContent('SMTP_HOSTNot set');
    expect(view.queryByText('Healthy')).not.toBeInTheDocument();
  });

  it('asks for one extension’s providers with their health, and shows each check', async () => {
    const fetchMock = serve(HTTP_OK, vaultStatus);
    const view = renderStatus({ extension: SECRET_VAULT, health: true });
    expect(await view.findByText('Degraded')).toBeInTheDocument();
    expect(view.getByText('sealed standby')).toBeInTheDocument();
    expect(view.getByText('Healthy')).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toContainEqual(
      expect.stringContaining(`${ROOT_PROVIDER_STATUS_PATH}?extension=${SECRET_VAULT}&health=true`),
    );
  });

  it('says Not configured once for a provider that is not set up, in the header and its colour', async () => {
    const mixed: RootProviderStatusResponse = {
      providers: [
        ...vaultStatus.providers,
        {
          provider: 'aws_secrets_manager',
          extension: SECRET_VAULT,
          configured: false,
          settings: [{ key: 'AWS_REGION', secret: false, set: false, value: null }],
          health: { status: 'not_configured', detail: '' },
        },
      ],
    };
    serve(HTTP_OK, mixed);
    const view = renderStatus({ extension: SECRET_VAULT, health: true });
    expect(await view.findByText('Degraded')).toBeInTheDocument();
    expect(view.getByText('Healthy')).toBeInTheDocument();
    const said = view.getAllByText(NOT_CONFIGURED);
    expect(said).toHaveLength(1);
    // The header's badge, with the severity it always had.
    expect(said[0]?.closest('p')).toBeNull();
    expect(said[0]).toHaveClass('bg-destructive');
    expect(view.queryByText('Down')).not.toBeInTheDocument();
  });

  it('shows a configured provider whose check says not_configured in a neutral badge on its health line', async () => {
    serve(HTTP_OK, {
      providers: [
        {
          provider: 'openbao',
          extension: SECRET_VAULT,
          configured: true,
          settings: [],
          health: { status: 'not_configured', detail: 'no mount yet' },
        },
      ],
    });
    const view = renderStatus({ extension: SECRET_VAULT, health: true });
    const badge = await view.findByText(NOT_CONFIGURED);
    expect(badge.closest('p')).toHaveTextContent('no mount yet');
    expect(badge).toHaveClass('text-foreground');
    expect(badge).not.toHaveClass('bg-destructive');
    expect(view.getByText('Configured')).toBeInTheDocument();
  });

  it('shows an unset optional setting as optional and muted, an unset required one as missing', async () => {
    serve(HTTP_OK, {
      providers: [
        {
          provider: 'smtp',
          extension: 'email',
          configured: true,
          settings: [
            { key: 'SMTP_HOST', secret: false, set: false, value: null, optional: false },
            { key: 'SMTP_REPLY_TO', secret: false, set: false, value: null, optional: true },
          ],
          health: null,
        },
      ],
    });
    const view = renderStatus();
    const optional = await view.findByText('Not set (optional)');
    expect(optional).toHaveClass('text-muted-foreground');
    expect(optional).not.toHaveClass('text-destructive');
    expect(view.getByText('Not set')).toHaveClass('text-destructive');
  });

  it('explains that the view is root only when the server refuses', async () => {
    serve(HTTP_FORBIDDEN, { detail: 'Root only' });
    const view = renderStatus();
    expect(await view.findByText('Only the root user can view provider environment configuration.')).toBeInTheDocument();
  });

  it('says so when no providers are loaded', async () => {
    serve(HTTP_OK, { providers: [] });
    const view = renderStatus();
    expect(await view.findByText('No providers are loaded.')).toBeInTheDocument();
  });

  it('names the extension when it has no providers loaded', async () => {
    serve(HTTP_OK, { providers: [] });
    const view = renderStatus({ extension: SECRET_VAULT });
    expect(await view.findByText(`No providers are loaded for the ${SECRET_VAULT} extension.`)).toBeInTheDocument();
  });
});
