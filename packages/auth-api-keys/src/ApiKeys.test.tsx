// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StepUpCancelledError, StepUpProvider } from 'zephyrex';
import { TestWrapper, testConfig } from 'zephyrex/testing';
import { API_KEYS_ENDPOINT, type ApiKey, ApiKeys, expiryFromDate, limitedNote, STALE_KEY } from './ApiKeys';

const SERVER = testConfig.server.baseUrl;
const ENDPOINT = `${SERVER}${API_KEYS_ENDPOINT}`;
const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const HTTP_NO_CONTENT = 204;
const HTTP_PRECONDITION_FAILED = 412;
const HTTP_UNPROCESSABLE = 422;

const json = (body: object, status = HTTP_OK): Response => new Response(JSON.stringify(body), { status });
/** The shell's read of the server's extensions: this server runs none, so no extensions banner shows. */
const isExtensionList = (input: RequestInfo | URL): boolean =>
  (input instanceof Request ? input.url : input.toString()).endsWith('/v1/extension');
const NO_EXTENSIONS = { extensions: [] };
const ISSUE_KEY = 'Issue key';
const KEY_NAME = 'Key name';
const ISSUED = 'zx_raw_key_3';
const AGENT_LIMIT = 'agent:scribe';
const DEPLOY_BODY = '{"name":"Deploy"}';
const SIGN_IN_AGAIN = { name: 'Sign in again' };

/** The server's answer when issuing needs a more recent sign-in than the session's (server 332afc3c). */
const STEP_UP_REFUSAL = {
  detail: { code: 'step_up_required', message: 'Issuing a key needs a recent sign-in.', max_age_seconds: 900 },
};

// The step-up dialog signs in again with a password; ZephyrexApp mounts its own provider once zephyrex does.
const renderKeys = (): ReturnType<typeof render> =>
  render(
    <TestWrapper>
      <StepUpProvider methods={{ password: true, passkey: false, oauthProviders: [] }}>
        <ApiKeys />
      </StepUpProvider>
    </TestWrapper>,
  );

describe('expiryFromDate', () => {
  it('is the end of the chosen day, or none', () => {
    expect(expiryFromDate('')).toBeUndefined();
    expect(new Date(expiryFromDate('2026-12-31') ?? '').getDate()).toBe(31);
  });
});

describe('limitedNote', () => {
  it('says what a key limited to one agent, or to another record, can do', () => {
    expect(limitedNote(AGENT_LIMIT)).toBe('Asks one agent only, as its X-API-Key header, and signs in nowhere else.');
    expect(limitedNote('chain:c1')).toBe('Reaches chain:c1 only, and signs in nowhere else.');
  });
});

describe('ApiKeys', () => {
  let keys: ApiKey[];
  let calls: { url: string; init: RequestInit | undefined }[];
  /** Whether the session's sign-in is older than issuing a key allows, until the user signs in again. */
  let signedInLongAgo: boolean;
  const issues = (): (RequestInit | undefined)[] =>
    calls.filter(({ url }) => url === `${ENDPOINT}/issue`).map(({ init }) => init);

  beforeEach(() => {
    signedInLongAgo = false;
    keys = [
      { id: 'k1', name: 'CI', created_at: '2026-09-01T00:00:00Z', last_used_at: null, expires_at: null },
      { id: 'k2', name: 'Old', created_at: '2026-08-01T00:00:00Z', is_revoked: true },
    ];
    calls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (isExtensionList(url)) {
          return Promise.resolve(json(NO_EXTENSIONS));
        }
        if (url === `${SERVER}/v1/user`) {
          // The step-up dialog's read of who is signed in.
          return Promise.resolve(json({ user: { id: 'u1', email: 'me@example.com' } }));
        }
        if (url === `${SERVER}/v1/user/reauthenticate`) {
          signedInLongAgo = false;
          return Promise.resolve(json({ token: 'renewed' }));
        }
        if (url === `${ENDPOINT}/issue`) {
          if (signedInLongAgo) {
            return Promise.resolve(json(STEP_UP_REFUSAL, HTTP_UNAUTHORIZED));
          }
          keys = [...keys, { id: 'k3', name: 'Deploy', created_at: '2026-09-30T00:00:00Z' }];
          return Promise.resolve(json({ id: 'k3', name: 'Deploy', key: ISSUED }));
        }
        if (url === `${ENDPOINT}/rotate`) {
          // As the server (5b8ffdbd): an If-Match names the key as read; a stale one replaces nothing.
          const current = keys.find((key) => key.id === 'k1');
          const sent = new Headers(init?.headers).get('If-Match');
          if (current !== undefined && sent !== null && sent !== `"${current.updated_at ?? current.created_at}"`) {
            return Promise.resolve(json({ detail: 'Stale', current }, HTTP_PRECONDITION_FAILED));
          }
          return Promise.resolve(json({ id: 'k1', name: 'CI', key: 'zx_raw_key_1b' }));
        }
        if (init?.method === 'DELETE') {
          keys = keys.filter((key) => !url.endsWith(`/${key.id}`));
          return Promise.resolve(new Response(null, { status: HTTP_NO_CONTENT }));
        }
        if (url.startsWith(`${ENDPOINT}?`)) {
          return Promise.resolve(json({ api_keys: keys, pagination: { has_more: false } }));
        }
        // The rest of the app shell's requests.
        return Promise.resolve(json({}));
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the keys that still work', async () => {
    const view = renderKeys();
    const list = await view.findByRole('list', { name: 'API keys' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByText('CI')).toBeInTheDocument();
  });

  it('issues a key and shows it once', async () => {
    const user = userEvent.setup();
    const view = renderKeys();
    await user.type(await view.findByLabelText(KEY_NAME), 'Deploy');
    await user.click(view.getByRole('button', { name: ISSUE_KEY }));
    expect(await view.findByText(ISSUED)).toBeInTheDocument();
    expect(calls.find(({ url }) => url === `${ENDPOINT}/issue`)?.init?.body).toBe(DEPLOY_BODY);
    await user.click(view.getByRole('button', { name: 'Done' }));
    expect(view.queryByText(ISSUED)).toBeNull();
    expect(await view.findByText('Deploy')).toBeInTheDocument();
  });

  it('copies a newly issued key', async () => {
    const user = userEvent.setup();
    // After setup, which installs a clipboard of its own.
    const writeText = vi.fn(async () => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const view = renderKeys();
    await user.type(await view.findByLabelText(KEY_NAME), 'Deploy');
    await user.click(view.getByRole('button', { name: ISSUE_KEY }));
    await user.click(await view.findByRole('button', { name: 'Copy key' }));
    expect(writeText).toHaveBeenCalledWith(ISSUED);
  });

  it('signs in again when issuing needs a recent sign-in, then issues the key once more', async () => {
    signedInLongAgo = true;
    const user = userEvent.setup();
    const view = renderKeys();
    await user.type(await view.findByLabelText(KEY_NAME), 'Deploy');
    await user.click(view.getByRole('button', { name: ISSUE_KEY }));
    const dialog = await view.findByRole('dialog', SIGN_IN_AGAIN);
    await within(dialog).findByText('Signed in as me@example.com');
    await user.type(within(dialog).getByLabelText('Password'), 'secret');
    await user.click(within(dialog).getByRole('button', SIGN_IN_AGAIN));
    expect(await view.findByText(ISSUED)).toBeInTheDocument();
    expect(issues().map((init) => init?.body)).toEqual([DEPLOY_BODY, DEPLOY_BODY]);
  });

  it('issues nothing when the user closes the sign-in, and says so', async () => {
    signedInLongAgo = true;
    const user = userEvent.setup();
    const view = renderKeys();
    await user.type(await view.findByLabelText(KEY_NAME), 'Deploy');
    await user.click(view.getByRole('button', { name: ISSUE_KEY }));
    await view.findByRole('dialog', SIGN_IN_AGAIN);
    await user.keyboard('{Escape}');
    expect(await view.findByRole('alert')).toHaveTextContent(new StepUpCancelledError().message);
    expect(issues()).toHaveLength(1);
    expect(view.queryByText(ISSUED)).toBeNull();
  });

  it('asks for a name before issuing', async () => {
    const user = userEvent.setup();
    const view = renderKeys();
    await user.click(await view.findByRole('button', { name: ISSUE_KEY }));
    expect(await view.findByRole('alert')).toHaveTextContent('Name the key');
    expect(calls.some(({ url }) => url.endsWith('/issue'))).toBe(false);
  });

  it('rotates a key, showing its replacement once', async () => {
    const user = userEvent.setup();
    const view = renderKeys();
    await user.click(await view.findByRole('button', { name: 'Rotate CI' }));
    expect(await view.findByText('zx_raw_key_1b')).toBeInTheDocument();
    expect(calls.find(({ url }) => url === `${ENDPOINT}/rotate`)?.init?.body).toBe('{"key_id":"k1"}');
  });

  it('rotates nothing when the key changed since the page read it, and says so', async () => {
    const user = userEvent.setup();
    const view = renderKeys();
    const rotate = await view.findByRole('button', { name: 'Rotate CI' });
    // Renamed on another device after the page read it.
    keys = keys.map((key) => (key.id === 'k1' ? { ...key, name: 'CI runner', updated_at: '2026-10-01T00:00:00Z' } : key));
    await user.click(rotate);
    expect(await view.findByText(STALE_KEY)).toBeInTheDocument();
    expect(view.queryByText('zx_raw_key_1b')).toBeNull();
    expect(await view.findByRole('button', { name: 'Rotate CI runner' })).toBeInTheDocument();
  });

  it("shows the server's reason when it refuses a key", async () => {
    vi.mocked(fetch).mockImplementation(async (url) =>
      Promise.resolve(
        url === `${ENDPOINT}/issue`
          ? json({ detail: 'API key limit reached' }, HTTP_UNPROCESSABLE)
          : isExtensionList(url)
            ? json(NO_EXTENSIONS)
            : json({ api_keys: [], pagination: { has_more: false } }),
      ),
    );
    const user = userEvent.setup();
    const view = renderKeys();
    await user.type(await view.findByLabelText(KEY_NAME), 'Deploy');
    await user.click(view.getByRole('button', { name: ISSUE_KEY }));
    expect(await view.findByRole('alert')).toHaveTextContent('API key limit reached');
  });

  it('revokes a key', async () => {
    const user = userEvent.setup();
    const view = renderKeys();
    await user.click(await view.findByRole('button', { name: 'Revoke CI' }));
    expect(await view.findByText('You have no API keys.')).toBeInTheDocument();
  });

  it('marks a key made on an agent’s page as asking that agent only', async () => {
    keys = [...keys, { id: 'k4', name: 'Nightly', created_at: '2026-09-02T00:00:00Z', limited_to: AGENT_LIMIT }];
    const view = renderKeys();
    const list = await view.findByRole('list', { name: 'API keys' });
    expect(within(list).getAllByText(limitedNote(AGENT_LIMIT))).toHaveLength(1);
  });
});
