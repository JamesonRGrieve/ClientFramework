// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, render, type RenderResult, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Denial } from './denialsApi';
import { AccessDenials, deniedWhat, deniedWho, endOfDay, NO_DENIALS_SERVER, ONLY_SHARERS } from './AccessDenials';
import { denialHandlers, denialOf, INTERN_ROLE, peopleHandlers, RECORD, TEAM, TEAMMATE } from './denials.mocks';
import { type Call, fetchFrom, recordingFetch, rowOf, writesOf } from '@/testing/msw';
import { TestWrapper } from '@/testing/TestWrapper';

const KEEP_OUT = 'Keep them out';
const KEPT_OUT = 'Kept out';
const PERSON = 'Person';
const GRACE = 'Grace';
const HTTP_UNPROCESSABLE = 422;
const LAST_DAY = '2027-01-31';
const INTERNS_IN_LAB = 'Interns in Lab';
const A_TEAM = 'A team';
const LAB = 'Lab';
const TEAM_LABEL = 'Team';
const INTERNS_ONLY = 'Interns only';
const NAMES = {
  people: new Map([[TEAMMATE, { id: TEAMMATE, display_name: GRACE }]]),
  teams: new Map([[TEAM, { id: TEAM, name: LAB }]]),
  roles: new Map([[INTERN_ROLE, { id: INTERN_ROLE, name: 'intern', friendly_name: 'Intern' }]]),
};

const view = (): RenderResult =>
  render(
    <TestWrapper>
      <AccessDenials resourceType={RECORD.type} resourceId={RECORD.id} />
    </TestWrapper>,
  );

/** Renders the record's denials over a server running acl_rbac, holding `denials`. */
function renderDenials(denials: Denial[], options: { mayShare?: boolean } = {}): { page: RenderResult; calls: Call[] } {
  const recording = recordingFetch(denialHandlers(denials, options));
  vi.stubGlobal('fetch', vi.fn(recording.fetch));
  return { page: view(), calls: recording.calls };
}

const denialReads = (calls: readonly Call[]): Call[] => calls.filter(({ url }) => url.includes('/v1/access-denial'));

describe('the words for a denial', () => {
  it('is the end of the chosen day, or none', () => {
    expect(endOfDay('')).toBeNull();
    expect(new Date(endOfDay(LAST_DAY) ?? '').getDate()).toBe(31);
  });

  it('names a person, a whole team, one role in a team, or an id it cannot name', () => {
    expect(deniedWho(denialOf('a', { user_id: TEAMMATE }), NAMES)).toBe(GRACE);
    expect(deniedWho(denialOf('b', { team_id: TEAM }), NAMES)).toBe('Everyone in Lab');
    expect(deniedWho(denialOf('c', { team_id: TEAM, role_id: INTERN_ROLE }), NAMES)).toBe(INTERNS_IN_LAB);
    expect(deniedWho(denialOf('d', { user_id: 'user-x' }), NAMES)).toBe('User user-x');
  });

  it('says what it forbids, and that a no to seeing forbids the rest', () => {
    expect(deniedWhat(denialOf('a', { deny_edit: true, deny_share: true }))).toBe('May not change it, share it');
    expect(deniedWhat(denialOf('b', { deny_view: true, deny_edit: true }))).toBe(
      'May not see it, nor do anything else with it',
    );
  });
});

describe('AccessDenials', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says a server without acl_rbac keeps nobody out, and asks it for no denials', async () => {
    const recording = recordingFetch(peopleHandlers());
    vi.stubGlobal('fetch', vi.fn(recording.fetch));
    const page = view();
    expect(await page.findByText(NO_DENIALS_SERVER)).toBeInTheDocument();
    expect(page.queryByRole('button', { name: KEEP_OUT })).not.toBeInTheDocument();
    expect(denialReads(recording.calls)).toEqual([]);
  });

  it('lists who is kept out, from what, and until when', async () => {
    const { page } = renderDenials([
      denialOf('d1', { user_id: TEAMMATE, deny_edit: true, deny_share: true }),
      denialOf('d2', { team_id: TEAM, role_id: INTERN_ROLE, deny_view: true, expires_at: '2027-01-31T12:00:00Z' }),
    ]);
    const list = await page.findByRole('list', { name: KEPT_OUT });
    // The names come with the teammates, teams and roles, each its own read.
    expect(await within(list).findByText(GRACE)).toBeInTheDocument();
    expect(await within(list).findByText(INTERNS_IN_LAB)).toBeInTheDocument();
    const [grace, interns] = within(list).getAllByRole('listitem');
    expect(grace).toHaveTextContent(GRACE);
    expect(grace).toHaveTextContent('May not change it, share it, until it is removed.');
    expect(interns).toHaveTextContent(INTERNS_IN_LAB);
    expect(interns).toHaveTextContent('May not see it, nor do anything else with it, until');
  });

  it('tells someone who may not share the record so, and offers them nothing to change', async () => {
    const { page } = renderDenials([], { mayShare: false });
    expect(await page.findByText(ONLY_SHARERS)).toBeInTheDocument();
    expect(page.queryByRole('form', { name: 'Keep someone out' })).not.toBeInTheDocument();
  });

  it('asks who and what first, then keeps a teammate out of what was ticked', async () => {
    const denials: Denial[] = [];
    const user = userEvent.setup();
    const { page, calls } = renderDenials(denials);
    expect(await page.findByText('Nobody is kept out of it.')).toBeInTheDocument();
    await user.click(page.getByRole('button', { name: KEEP_OUT }));
    expect(page.getByText('Choose who to keep out.')).toBeInTheDocument();
    await page.findByRole('option', { name: GRACE });
    await user.selectOptions(page.getByLabelText(PERSON), GRACE);
    await user.click(page.getByRole('button', { name: KEEP_OUT }));
    expect(page.getByText('Choose what they may not do.')).toBeInTheDocument();
    await user.click(page.getByRole('checkbox', { name: 'Run it' }));
    await user.click(page.getByRole('checkbox', { name: 'Copy it' }));
    await user.click(page.getByRole('button', { name: KEEP_OUT }));
    const list = await page.findByRole('list', { name: KEPT_OUT });
    expect(list).toHaveTextContent('May not run it, copy it, until it is removed.');
    expect(denials).toHaveLength(1);
    expect(rowOf(denials, 'denial-1')).toMatchObject({ user_id: TEAMMATE, deny_execute: true, deny_copy: true });
    expect(writesOf(calls).map(([method, path]) => [method, path])).toEqual([['POST', '/v1/access-denial']]);
    expect(page.getByLabelText(PERSON)).toHaveValue('');
  });

  it('keeps one role of a team out until a day, and only that role', async () => {
    const denials: Denial[] = [];
    const user = userEvent.setup();
    const { page } = renderDenials(denials);
    await user.click(await page.findByRole('radio', { name: A_TEAM }));
    await page.findByRole('option', { name: LAB });
    await user.selectOptions(page.getByLabelText(TEAM_LABEL), LAB);
    await page.findByRole('option', { name: INTERNS_ONLY });
    const roles = within(page.getByLabelText('Who in it'))
      .getAllByRole('option')
      .map(({ textContent }) => textContent);
    expect(roles).toEqual(['Everyone in the team', 'Users only', 'Admins only', INTERNS_ONLY]);
    await user.selectOptions(page.getByLabelText('Who in it'), INTERNS_ONLY);
    await user.click(page.getByRole('checkbox', { name: /See it/u }));
    fireEvent.change(page.getByLabelText('Until (optional)'), { target: { value: LAST_DAY } });
    await user.click(page.getByRole('button', { name: KEEP_OUT }));
    expect(await page.findByText(INTERNS_IN_LAB)).toBeInTheDocument();
    expect(rowOf(denials, 'denial-1')).toMatchObject({
      team_id: TEAM,
      role_id: INTERN_ROLE,
      deny_view: true,
      expires_at: endOfDay(LAST_DAY),
    });
  });

  it('shows why the server refused a denial, and keeps what was chosen', async () => {
    const answer = fetchFrom(denialHandlers([]));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const request = new Request(input instanceof Request ? input : String(input), init);
        return request.method === 'POST'
          ? Response.json({ detail: 'This would shut you out too: you are in that team' }, { status: HTTP_UNPROCESSABLE })
          : answer(request);
      }),
    );
    const user = userEvent.setup();
    const page = view();
    await user.click(await page.findByRole('radio', { name: A_TEAM }));
    await page.findByRole('option', { name: LAB });
    await user.selectOptions(page.getByLabelText(TEAM_LABEL), LAB);
    await user.click(page.getByRole('checkbox', { name: 'Change it' }));
    await user.click(page.getByRole('button', { name: KEEP_OUT }));
    expect(await page.findByText(/shut you out too/u)).toBeInTheDocument();
    expect(page.getByLabelText(TEAM_LABEL)).toHaveValue(TEAM);
  });

  it('lets someone back in, the removal held to the denial as read', async () => {
    const denials = [denialOf('d1', { user_id: TEAMMATE, deny_edit: true })];
    const user = userEvent.setup();
    const { page, calls } = renderDenials(denials);
    await user.click(await page.findByRole('button', { name: `Let ${GRACE} back in` }));
    expect(await page.findByText('Nobody is kept out of it.')).toBeInTheDocument();
    expect(denials).toEqual([]);
    expect(writesOf(calls).map(([method, path, , ifMatch]) => [method, path, ifMatch])).toEqual([
      ['DELETE', '/v1/access-denial/d1', '"2026-12-30T09:00:00.000001"'],
    ]);
  });

  it('removes nothing when the denial changed since it was read, and asks first', async () => {
    const denials = [denialOf('d1', { user_id: TEAMMATE, deny_edit: true })];
    const user = userEvent.setup();
    const { page } = renderDenials(denials);
    const remove = await page.findByRole('button', { name: `Let ${GRACE} back in` });
    rowOf(denials, 'd1').updated_at = '2026-12-31T10:00:00.000001';
    await user.click(remove);
    expect(await page.findByRole('button', { name: 'Remove anyway' })).toBeInTheDocument();
    expect(denials).toHaveLength(1);
    await user.click(page.getByRole('button', { name: 'Remove anyway' }));
    await vi.waitFor(() => {
      expect(denials).toEqual([]);
    });
  });
});
