// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';
import { StepUpProvider } from 'zephyrex';
import { TestWrapper, testConfig } from 'zephyrex/testing';
import { z } from 'zod';
import { INVALID_CODE, SIGNED_IN_AGAIN } from './mfaApi';
import { MfaSettings } from './MfaSettings';

const SERVER = testConfig.server.baseUrl;
const RECOVERY_CODE = 'AAAAA-11111';
const RECOVERY_CODES = [RECOVERY_CODE, 'BBBBB-22222'];
const CODE_FIELD = 'Code from the app';
const CODES_LIST = 'Recovery codes';
const HTTP_OK = 200;
const HTTP_NO_CONTENT = 204;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const CODE_LABEL = 'Authenticator or recovery code';
const TURN_OFF = { name: 'Turn off' };

type Method = { id: string; method_type: string; is_enabled: boolean; is_primary: boolean; verification: boolean };

/** The server's answer when turning a verified method off needs a more recent sign-in (server 332afc3c). */
const STEP_UP_REFUSAL = {
  detail: { code: 'step_up_required', message: 'This needs a recent sign-in.', max_age_seconds: 900 },
};

/**
 * A tiny in-memory stand-in for the server's MFA routes, recording each write. With `signedInLongAgo`,
 * disarming a verified method first asks for a recent sign-in, which a password and a second factor
 * give. As the server (de00ca6f), an app code is taken once: one used to sign in again is refused after.
 */
const fakeServer = (initial: Method[], { signedInLongAgo = false } = {}): { fetchMock: Mock; writes: string[] } => {
  let methods = [...initial];
  let recent = !signedInLongAgo;
  const used = new Set<string>();
  const writes: string[] = [];
  const json = (body: object, status = HTTP_OK): Response => new Response(JSON.stringify(body), { status });
  const codeOf = (body: BodyInit | null | undefined): string =>
    z.object({ code: z.string() }).parse(JSON.parse(typeof body === 'string' ? body : '{}')).code;
  /** The server's code check, with its replay rule. */
  const takes = (body: BodyInit | null | undefined): boolean => {
    const code = codeOf(body);
    if (used.has(code)) {
      return false;
    }
    used.add(code);
    return true;
  };
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith('/v1/extension')) {
      // The shell's read of the server's extensions: it runs none, so no extensions banner shows.
      return Promise.resolve(json({ extensions: [] }));
    }
    if (url === `${SERVER}/v1/user`) {
      // The step-up dialog's read of who is signed in.
      return Promise.resolve(json({ user: { id: 'u1', email: 'me@example.com' } }));
    }
    if (url === `${SERVER}/v1/user/reauthenticate`) {
      return Promise.resolve(
        json({ mfa_required: true, challenge_token: 'c1', methods: [{ id: 'm1', method_type: 'totp' }] }),
      );
    }
    if (url === `${SERVER}/v1/user/authorize/mfa`) {
      used.add(codeOf(init.body));
      recent = true;
      return Promise.resolve(json({ token: 'renewed' }));
    }
    const [path = ''] = url.replace(`${SERVER}/v1/user/mfa`, '').split('?');
    const method = init.method ?? 'GET';
    if (method !== 'GET') {
      writes.push(`${method} ${path} ${typeof init.body === 'string' ? init.body : ''}`);
    }
    if (method === 'GET' && path === '') {
      return Promise.resolve(json({ multifactor_methods: methods, pagination: { has_more: false } }));
    }
    if (method === 'POST' && path === '') {
      const created = { id: 'm-new', method_type: 'totp', is_enabled: true, is_primary: false, verification: false };
      methods = [...methods, created];
      return Promise.resolve(json({ multifactor_method: created }));
    }
    if (path.endsWith('/totp/provisioning')) {
      return Promise.resolve(json({ provisioning_uri: 'otpauth://totp/App:ada?secret=KEY123', secret: 'KEY123' }));
    }
    if (path.endsWith('/verify')) {
      const ok = init.body === '{"code":"123456"}';
      if (ok) {
        methods = methods.map((m) => ({ ...m, verification: true }));
      }
      return Promise.resolve(json({ verified: ok }));
    }
    if (path.endsWith('/recovery/generate')) {
      return Promise.resolve(json(RECOVERY_CODES));
    }
    const verified = methods.find(({ id }) => path.startsWith(`/${id}/`))?.verification === true;
    if (verified && (path.endsWith('/disable') || path.endsWith('/delete'))) {
      // As the server's _require_code_if_verified: the recent sign-in first, then the code.
      if (!recent) {
        return Promise.resolve(json(STEP_UP_REFUSAL, HTTP_UNAUTHORIZED));
      }
      if (!takes(init.body)) {
        return Promise.resolve(json({ detail: INVALID_CODE }, HTTP_FORBIDDEN));
      }
    }
    if (path.endsWith('/disable')) {
      methods = methods.map((m) => ({ ...m, is_enabled: false }));
      return Promise.resolve(json({ disabled: true }));
    }
    if (path.endsWith('/delete')) {
      methods = [];
      return Promise.resolve(new Response(null, { status: HTTP_NO_CONTENT }));
    }
    return Promise.resolve(json({}));
  });
  vi.stubGlobal('fetch', fetchMock);
  return { fetchMock, writes };
};

// The step-up dialog signs in again with a password; ZephyrexApp mounts its own provider once zephyrex does.
const renderSettings = (): ReturnType<typeof render> =>
  render(
    <TestWrapper>
      <StepUpProvider methods={{ password: true, passkey: false, oauthProviders: [] }}>
        <MfaSettings />
      </StepUpProvider>
    </TestWrapper>,
  );

const enrolled: Method = { id: 'm1', method_type: 'totp', is_enabled: true, is_primary: true, verification: true };

describe('MfaSettings', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sets up an authenticator app: QR and key, then a code, then one-time recovery codes', async () => {
    const { writes } = fakeServer([]);
    const user = userEvent.setup();
    const view = renderSettings();

    await user.click(await view.findByRole('button', { name: 'Set up an authenticator app' }));
    expect(await view.findByTitle('Authenticator app QR code')).toBeInTheDocument();
    expect(view.getByText('KEY123')).toBeInTheDocument();

    await user.type(view.getByLabelText(CODE_FIELD), '000000');
    await user.click(view.getByRole('button', { name: 'Turn on' }));
    expect(await view.findByRole('alert')).toHaveTextContent('That code didn’t match');

    await user.clear(view.getByLabelText(CODE_FIELD));
    await user.type(view.getByLabelText(CODE_FIELD), '123456');
    await user.click(view.getByRole('button', { name: 'Turn on' }));
    const codes = await view.findByRole('list', { name: CODES_LIST });
    expect(
      within(codes)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(RECOVERY_CODES);

    await user.click(view.getByRole('button', { name: 'I’ve saved them' }));
    expect(view.queryByRole('list', { name: CODES_LIST })).not.toBeInTheDocument();
    expect(writes).toEqual([
      'POST  {"multifactor_method":{"method_type":"totp"}}',
      'POST /m-new/verify {"code":"000000"}',
      'POST /m-new/verify {"code":"123456"}',
      'POST /m-new/recovery/generate {"count":10}',
    ]);
  });

  it('asks for a current code before turning an enrolled method off', async () => {
    const { writes } = fakeServer([enrolled]);
    const user = userEvent.setup();
    const view = renderSettings();

    const methods = await view.findByRole('list', { name: 'Sign-in methods' });
    expect(methods).toHaveTextContent('Authenticator app');
    expect(methods).toHaveTextContent('On');
    await user.click(within(methods).getByRole('button', TURN_OFF));
    const form = view.getByRole('form', TURN_OFF);
    await user.type(within(form).getByLabelText(CODE_LABEL), RECOVERY_CODE);
    await user.click(within(form).getByRole('button', TURN_OFF));

    expect(await within(methods).findByText('Off')).toBeInTheDocument();
    expect(writes).toEqual([`POST /m1/disable {"code":"${RECOVERY_CODE}"}`]);
  });

  it('signs in again when turning off needs a recent sign-in, then asks for a new code', async () => {
    const { writes } = fakeServer([enrolled], { signedInLongAgo: true });
    const user = userEvent.setup();
    const view = renderSettings();

    const methods = await view.findByRole('list', { name: 'Sign-in methods' });
    await user.click(within(methods).getByRole('button', TURN_OFF));
    const form = view.getByRole('form', TURN_OFF);
    await user.type(within(form).getByLabelText(CODE_LABEL), '123456');
    await user.click(within(form).getByRole('button', TURN_OFF));

    // Signing in again, with the same code from the app for the second factor.
    const dialog = await view.findByRole('dialog', { name: 'Sign in again' });
    await within(dialog).findByText('Signed in as me@example.com');
    await user.type(within(dialog).getByLabelText('Password'), 'secret');
    await user.click(within(dialog).getByRole('button', { name: 'Sign in again' }));
    await user.type(await within(dialog).findByLabelText(CODE_LABEL), '123456');
    await user.click(within(dialog).getByRole('button', { name: 'Verify' }));

    // That code is spent, so the change sent again is refused: the user is asked for the next one.
    expect(await view.findByRole('alert')).toHaveTextContent(SIGNED_IN_AGAIN);
    expect(methods).toHaveTextContent('On');
    await user.clear(within(form).getByLabelText(CODE_LABEL));
    await user.type(within(form).getByLabelText(CODE_LABEL), '654321');
    await user.click(within(form).getByRole('button', TURN_OFF));

    expect(await within(methods).findByText('Off')).toBeInTheDocument();
    expect(writes).toEqual([
      'POST /m1/disable {"code":"123456"}',
      'POST /m1/disable {"code":"123456"}',
      'POST /m1/disable {"code":"654321"}',
    ]);
  });

  it('removes an unfinished setup without a code', async () => {
    const { writes } = fakeServer([{ ...enrolled, verification: false, is_primary: false }]);
    const user = userEvent.setup();
    const view = renderSettings();

    const methods = await view.findByRole('list', { name: 'Sign-in methods' });
    expect(methods).toHaveTextContent('Setup not finished');
    await user.click(within(methods).getByRole('button', { name: 'Remove' }));
    expect(await view.findByRole('button', { name: 'Set up an authenticator app' })).toBeInTheDocument();
    expect(writes).toEqual(['POST /m1/delete {}']);
  });

  it('shows new recovery codes once on request', async () => {
    fakeServer([enrolled]);
    const user = userEvent.setup();
    const view = renderSettings();
    await user.click(await view.findByRole('button', { name: 'New recovery codes' }));
    expect(await view.findByRole('list', { name: CODES_LIST })).toHaveTextContent(RECOVERY_CODE);
  });
});
