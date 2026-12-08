// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CSRF_COOKIE, useAuthServer, useStepUp } from '@zephyrex/auth';
import { setCookie } from 'cookies-next/client';
import { type ReactNode, useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import type * as Registry from './ExtensionRegistry';
import { useExtensionsProblem } from './ExtensionRegistry';
import { useClient } from './hooks';
import { notifySessionChanged, SESSION_CHANGED_EVENT } from './sessionSignal';
import type { ZephyrexConfig } from './types';
import { ZephyrexApp } from './ZephyrexApp';
import { useZephyrexConfig } from './ZephyrexProvider';
import { withoutSession } from '@/testing/session';

vi.mock('./ExtensionRegistry', async (importOriginal) => ({
  ...(await importOriginal<typeof Registry>()),
  useExtensionsProblem: vi.fn(() => null),
}));

// Signed out (no session cookie), so nothing asks the API: only the mocked problem shows.
const testConfig: ZephyrexConfig = { server: { baseUrl: 'http://localhost:1996' }, app: { name: 'Test App' } };
const EXTENSIONS_FAILED = 'The list of features this server runs could not be loaded.';

describe('ZephyrexApp when the extension list does not load', () => {
  afterEach(() => {
    vi.mocked(useExtensionsProblem).mockReturnValue(null);
  });

  it('says nothing while the list is read or once it is', () => {
    render(
      <ZephyrexApp config={testConfig}>
        <p>The page.</p>
      </ZephyrexApp>,
    );
    expect(screen.getByText('The page.')).toBeInTheDocument();
    expect(screen.queryByText(EXTENSIONS_FAILED)).not.toBeInTheDocument();
  });

  it('says once that it did not load, with the reason, and reads it again on request', async () => {
    const retry = vi.fn(async () => Promise.resolve(undefined));
    vi.mocked(useExtensionsProblem).mockReturnValue({ error: new Error('Bad gateway'), retry });
    render(
      <ZephyrexApp config={testConfig}>
        <p>The page.</p>
      </ZephyrexApp>,
    );
    expect(screen.getByText('The page.')).toBeInTheDocument();
    expect(screen.getAllByText(EXTENSIONS_FAILED)).toHaveLength(1);
    expect(screen.getByText('Bad gateway')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await Promise.resolve();
    });
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

const SERVER = testConfig.server.baseUrl;
const HTTP_OK = 200;
const HTTP_UNAUTHORIZED = 401;
const ME = { id: 'u1', email: 'me@example.com' };
const API_KEY = '/v1/api-key';
const SIGN_IN_AGAIN = 'To issue an API key, sign in again';
const SAVED = 'saved';
const SIGN_IN = 'Sign in again';
const COOKIE_PATH = { path: '/' };

const json = (body: object, status = HTTP_OK): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** The server's step-up refusal: 401 with detail.code step_up_required. */
const stepUpRefusal = (): Response =>
  json({ detail: { code: 'step_up_required', message: SIGN_IN_AGAIN, max_age_seconds: 900 } }, HTTP_UNAUTHORIZED);

/**
 * The server: the account, no extensions, a password sign-in again that succeeds, and API key issues
 * answered in turn by `issues` (200 once they run out). Returns the requests' paths.
 */
function serve(issues: (() => Response)[] = []): string[] {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: Request | URL | string) => {
      const path = new URL(input instanceof Request ? input.url : String(input)).pathname;
      asked.push(path);
      if (path === API_KEY) {
        return Promise.resolve((issues.shift() ?? (() => json({ api_key: { id: 'k1' } })))());
      }
      if (path === '/v1/user/reauthenticate') {
        return Promise.resolve(json({ token: 't' }));
      }
      if (path === '/v1/user') {
        return Promise.resolve(json({ user: ME }));
      }
      return Promise.resolve(json({ extensions: [] }));
    }),
  );
  return asked;
}

/** Issues an API key, through the step-up when `guarded`, and shows how it ended. */
function IssueKey({ guarded }: { guarded: boolean }): ReactNode {
  const client = useClient();
  const { guard } = useStepUp();
  const [outcome, setOutcome] = useState('');
  const issue = async (): Promise<string> => {
    await client.post(API_KEY, { api_key: { name: 'ci' } });
    return SAVED;
  };
  return (
    <div>
      <button
        type='button'
        onClick={() => {
          (guarded ? guard(issue) : issue()).then(setOutcome, (error: Error) => {
            setOutcome(error.name);
          });
        }}
      >
        Issue
      </button>
      <output aria-label='outcome'>{outcome}</output>
    </div>
  );
}

/** A page that counts its mounts: a new session's cache mounts it again. */
function countedPage(): { mounted: Mock<() => void>; Page: () => ReactNode } {
  const mounted = vi.fn<() => void>();
  return {
    mounted,
    Page: function Page(): ReactNode {
      useEffect(mounted, []);
      return <p>The page.</p>;
    },
  };
}

const showApp = (ui: ReactNode, config: ZephyrexConfig = testConfig): ReturnType<typeof render> =>
  render(<ZephyrexApp config={config}>{ui}</ZephyrexApp>);

describe("ZephyrexApp's providers", () => {
  beforeEach(() => {
    serve();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hands every provider the app config: the config, the API and auth servers, and the step-up', () => {
    function Probe(): ReactNode {
      const { config } = useZephyrexConfig();
      const client = useClient();
      const authServer = useAuthServer();
      const { guard } = useStepUp();
      return <p>{[config.app.name, client.url('/v1/user'), authServer, typeof guard].join(' | ')}</p>;
    }
    showApp(<Probe />);
    expect(screen.getByText(`Test App | ${SERVER}/v1/user | ${SERVER} | function`)).toBeInTheDocument();
  });

  it('starts the page again on a new cache when another session replaces the one it had', () => {
    const { mounted, Page } = countedPage();
    showApp(<Page />);
    expect(mounted).toHaveBeenCalledTimes(1);
    act(() => {
      setCookie(CSRF_COOKIE, 'another-session', COOKIE_PATH);
      notifySessionChanged();
    });
    expect(mounted).toHaveBeenCalledTimes(2);
  });

  it('keeps the page when signing in from signed out', () => {
    withoutSession();
    const { mounted, Page } = countedPage();
    showApp(<Page />);
    act(() => {
      setCookie(CSRF_COOKIE, 'csrf-test', COOKIE_PATH);
      notifySessionChanged();
    });
    expect(mounted).toHaveBeenCalledTimes(1);
  });
});

describe('ZephyrexApp and an action that asks for a recent sign-in', () => {
  const sessionNotices = vi.fn<() => void>();

  beforeEach(() => {
    sessionNotices.mockClear();
    window.addEventListener(SESSION_CHANGED_EVENT, sessionNotices);
  });
  afterEach(() => {
    window.removeEventListener(SESSION_CHANGED_EVENT, sessionNotices);
    vi.unstubAllGlobals();
  });

  it('signs the same account in again for a guarded action, keeping the session, and sends it once more', async () => {
    const asked = serve([stepUpRefusal]);
    const user = userEvent.setup();
    showApp(<IssueKey guarded />);
    await user.click(screen.getByRole('button', { name: 'Issue' }));
    expect(await screen.findByRole('dialog', { name: SIGN_IN })).toBeInTheDocument();
    expect(screen.getByText(SIGN_IN_AGAIN)).toBeInTheDocument();
    // Asked to sign in again, not signed out: no session notice, and the page is still there.
    expect(sessionNotices).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText('Password'), 'secret');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: SIGN_IN })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: SIGN_IN }));
    await waitFor(() => {
      expect(screen.getByRole('status', { name: 'outcome' })).toHaveTextContent(SAVED);
    });
    expect(asked.filter((path) => path === API_KEY)).toHaveLength(2);
    expect(asked).toContain('/v1/user/reauthenticate');
  });

  it('answers StepUpCancelledError when the user closes the sign-in, and sends nothing again', async () => {
    const asked = serve([stepUpRefusal]);
    const user = userEvent.setup();
    showApp(<IssueKey guarded />);
    await user.click(screen.getByRole('button', { name: 'Issue' }));
    await screen.findByRole('dialog', { name: SIGN_IN });
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.getByRole('status', { name: 'outcome' })).toHaveTextContent('StepUpCancelledError');
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(asked.filter((path) => path === API_KEY)).toHaveLength(1);
    expect(sessionNotices).not.toHaveBeenCalled();
  });

  it('leaves an unguarded action to fail with StepUpRequiredError: no sign-in, and not signed out', async () => {
    serve([stepUpRefusal]);
    const user = userEvent.setup();
    showApp(<IssueKey guarded={false} />);
    await user.click(screen.getByRole('button', { name: 'Issue' }));
    await waitFor(() => {
      expect(screen.getByRole('status', { name: 'outcome' })).toHaveTextContent('StepUpRequiredError');
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(sessionNotices).not.toHaveBeenCalled();
  });

  it("offers the app's own ways in: no password when the app turns it off, and its identity providers", async () => {
    serve([stepUpRefusal]);
    const user = userEvent.setup();
    showApp(<IssueKey guarded />, { ...testConfig, auth: { authModes: { basic: false }, oauthProviders: ['google'] } });
    await user.click(screen.getByRole('button', { name: 'Issue' }));
    await screen.findByRole('dialog', { name: SIGN_IN });
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in again with google' })).toBeInTheDocument();
  });
});
