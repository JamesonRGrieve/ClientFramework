// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, waitFor } from '@testing-library/react';
import type { ComponentType, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TeamFound } from './TeamFound';
import { withSession } from '@/testing/session';
import { TestWrapper, testConfig, wrapperWith } from '@/testing/TestWrapper';

const SERVER = testConfig.server.baseUrl;
const ALPHA = '11111111-1111-1111-1111-111111111111';
const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_SERVER_ERROR = 500;
const PAGE = 'The team page';
const NOT_FOUND = 'Team not found';
const TEAM_PATH = `${SERVER}/v1/team/${ALPHA}`;
const MEMBERS_PATH = `${TEAM_PATH}/user`;

const json = (body: object, status = HTTP_OK): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** The server's 404 for a team the caller can't see. */
const unseen = (): Response => json({ detail: NOT_FOUND }, HTTP_NOT_FOUND);

let signOut: () => void = () => undefined;
/** What GET /v1/team/{ALPHA} answers; while `held` is set, it waits on it first. */
let answer: () => Response;
let held: Promise<void> | null;
let calls: string[];

beforeEach(() => {
  signOut = withSession();
  answer = () => json({ team: { id: ALPHA, name: 'Alpha', description: null } });
  held = null;
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: URL | string) => {
      const url = String(input);
      calls.push(url);
      if (url === TEAM_PATH) {
        await held;
        return answer();
      }
      if (url === MEMBERS_PATH) {
        return json({ user_teams: [] });
      }
      if (url === `${SERVER}/v1/user`) {
        return json({ user: { id: 'u-me', email: 'me@example.com' } });
      }
      // The app's own reads answer as the server does, so the only alert is the one under test.
      if (url === `${SERVER}/v1/extension`) {
        return json({ extensions: [] });
      }
      return json({});
    }),
  );
});
afterEach(() => {
  signOut();
  vi.unstubAllGlobals();
});

const renderFound = (
  teamId: string | undefined,
  Wrapper: ComponentType<{ children: ReactNode }> = TestWrapper,
): ReturnType<typeof render> =>
  render(
    <Wrapper>
      <TeamFound teamId={teamId}>
        <p>{PAGE}</p>
      </TeamFound>
    </Wrapper>,
  );

const teamReads = (): number => calls.filter((url) => url === TEAM_PATH).length;

describe('TeamFound', () => {
  it('shows the page once the server has the team', async () => {
    const view = renderFound(ALPHA);
    expect(await view.findByText(PAGE)).toBeInTheDocument();
    expect(view.queryByRole('heading', { name: NOT_FOUND })).toBeNull();
  });

  it('shows the page for the active team at once, asking the server for no team', () => {
    const view = renderFound(undefined);
    expect(view.getByText(PAGE)).toBeInTheDocument();
    expect(teamReads()).toBe(0);
  });

  it('says the team is loading until the answer comes, asking for its members beside it', async () => {
    let release: () => void = () => undefined;
    held = new Promise((resolve) => {
      release = resolve;
    });
    const view = renderFound(ALPHA);
    expect(view.getByRole('heading', { level: 1, name: 'Team management' })).toBeInTheDocument();
    expect(view.getByRole('status')).toHaveTextContent('Loading the team…');
    expect(view.queryByText(PAGE)).toBeNull();
    // The members read starts while the team's is still out, not after it.
    await waitFor(() => {
      expect(calls).toContain(MEMBERS_PATH);
    });
    release();
    expect(await view.findByText(PAGE)).toBeInTheDocument();
  });

  it("says Team not found on the server's 404, with a way back to your teams, and asks only once", async () => {
    answer = unseen;
    const view = renderFound(ALPHA);
    expect(await view.findByRole('heading', { level: 1, name: NOT_FOUND })).toBeInTheDocument();
    expect(view.getByText('It may have been removed, or you’re not a member.')).toBeInTheDocument();
    expect(view.getByRole('link', { name: 'Back to your teams' })).toHaveAttribute('href', '/user/manage#your-teams');
    // A settled answer: no failed load on show, and nothing to try again.
    expect(view.queryByRole('alert')).toBeNull();
    expect(view.queryByRole('button', { name: /try again/i })).toBeNull();
    expect(view.queryByText(PAGE)).toBeNull();
    expect(teamReads()).toBe(1);
  });

  it("links back to your teams under the app's own auth path", async () => {
    answer = unseen;
    const view = renderFound(ALPHA, wrapperWith({ auth: { authPath: '/account' } }));
    expect(await view.findByRole('link', { name: 'Back to your teams' })).toHaveAttribute(
      'href',
      '/account/manage#your-teams',
    );
  });

  it('shows any other failure as a problem loading this team, not as Team not found', async () => {
    answer = () => json({ detail: 'Database unavailable' }, HTTP_SERVER_ERROR);
    const view = renderFound(ALPHA);
    expect(await view.findByRole('alert')).toHaveTextContent('This team could not be loaded.');
    expect(view.getByRole('heading', { level: 1, name: 'Team management' })).toBeInTheDocument();
    expect(view.queryByRole('heading', { name: NOT_FOUND })).toBeNull();
    expect(view.queryByText(PAGE)).toBeNull();
  });
});
