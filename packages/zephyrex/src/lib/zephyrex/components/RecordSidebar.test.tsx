// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecordSidebar, type RecordSidebarProps, type SwitchableRecord } from './RecordSidebar';
import { TestWrapper, testConfig } from '@/testing/TestWrapper';

const push = vi.fn();
vi.mock('next/navigation.js', () => ({ useRouter: () => ({ push }), usePathname: () => '/agents/scribe' }));

const SERVER = testConfig.server.baseUrl;
const HTTP_OK = 200;
const HTTP_UNAVAILABLE = 503;
const PICKER = 'Agent';
const OWNERS = 'Whose agents';
const ME = 'u-me';
const OPERATIONS = 'Operations';
const A_TEAM = 'A team';
const GONE_TEAM = 'A team you can no longer see';

const json = (body: object, status = HTTP_OK): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const RECORDS: SwitchableRecord[] = [
  { id: 'scribe', name: 'Scribe', team_id: null, user_id: ME },
  { id: 'helper', name: 'Helper' },
  { id: 'clerk', name: 'Clerk', team_id: 'team-ops', user_id: ME },
  { id: 'porter', name: 'Porter', team_id: 'team-gone' },
];

const renderSidebar = (props: Partial<RecordSidebarProps> = {}): ReturnType<typeof render> =>
  render(
    <TestWrapper>
      <RecordSidebar
        noun='Agent'
        plural='agents'
        records={RECORDS}
        error={undefined}
        onRetry={async () => Promise.resolve()}
        currentId='scribe'
        hrefOf={(id) => `/agents/${id}`}
        actions={[
          { label: 'New agent', href: '/agents', kind: 'create' },
          { label: 'Rename or delete', href: '#details', kind: 'edit' },
        ]}
        {...props}
      />
    </TestWrapper>,
  );

describe('RecordSidebar', () => {
  /** While set, the teams read waits on it before answering. */
  let teamsHeld: Promise<void> | null;
  let teamsDown: boolean;

  beforeEach(() => {
    push.mockReset();
    teamsHeld = null;
    teamsDown = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: URL | string) => {
        const url = String(input);
        if (url === `${SERVER}/v1/user`) {
          return Promise.resolve(json({ user: { id: ME, email: 'me@example.com' } }));
        }
        if (url === `${SERVER}/v1/team`) {
          await teamsHeld;
          return Promise.resolve(
            teamsDown
              ? json({ detail: 'Server unavailable' }, HTTP_UNAVAILABLE)
              : json({ teams: [{ id: 'team-ops', name: OPERATIONS, description: null }] }),
          );
        }
        return Promise.resolve(json({ extensions: [] }));
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('offers the user’s own records, the one shown chosen, and opens another’s page', async () => {
    const user = userEvent.setup();
    const view = renderSidebar();
    await view.findByLabelText(OWNERS);
    const picker = view.getByLabelText(PICKER);
    expect(picker).toHaveValue('scribe');
    expect(view.getAllByRole('option', { name: /Scribe|Helper/ })).toHaveLength(2);
    expect(view.queryByRole('option', { name: 'Clerk' })).toBeNull();
    await user.selectOptions(picker, 'Helper');
    expect(push).toHaveBeenCalledWith('/agents/helper');
  });

  it('switches to a team’s records, naming a team the user can no longer see', async () => {
    const user = userEvent.setup();
    const view = renderSidebar();
    const owners = await view.findByLabelText(OWNERS);
    expect(await view.findByRole('option', { name: OPERATIONS })).toBeInTheDocument();
    expect(view.getByRole('option', { name: GONE_TEAM })).toBeInTheDocument();
    await user.selectOptions(owners, OPERATIONS);
    expect(view.getByLabelText(PICKER)).toHaveValue('');
    expect(view.getByRole('option', { name: 'Clerk' })).toBeInTheDocument();
    expect(view.queryByRole('option', { name: 'Helper' })).toBeNull();
    await user.selectOptions(view.getByLabelText(PICKER), 'Clerk');
    expect(push).toHaveBeenCalledWith('/agents/clerk');
  });

  it('groups another user’s record, without a team, as shared with the user', async () => {
    const user = userEvent.setup();
    const view = renderSidebar({ records: [...RECORDS, { id: 'lent', name: 'Lent', team_id: null, user_id: 'u-other' }] });
    const owners = await view.findByLabelText(OWNERS);
    expect(view.queryByRole('option', { name: 'Lent' })).toBeNull();
    await user.selectOptions(owners, 'Shared with you');
    expect(view.getByRole('option', { name: 'Lent' })).toBeInTheDocument();
    expect(view.queryByRole('option', { name: 'Scribe' })).toBeNull();
  });

  it('starts on the team holding the record shown, and offers no owners when every record is the user’s', async () => {
    const shown = renderSidebar({ currentId: 'clerk' });
    expect(await shown.findByLabelText(OWNERS)).toHaveValue('team-ops');
    expect(shown.getByLabelText(PICKER)).toHaveValue('clerk');
    shown.unmount();
    const own = renderSidebar({ records: RECORDS.slice(0, 2) });
    expect(await own.findByRole('option', { name: 'Helper' })).toBeInTheDocument();
    expect(own.queryByLabelText(OWNERS)).toBeNull();
  });

  it('names a team only once the teams have loaded', async () => {
    let release = (): void => undefined;
    teamsHeld = new Promise<void>((resolve) => {
      release = resolve;
    });
    const view = renderSidebar();
    await view.findByLabelText(OWNERS);
    expect(view.getAllByRole('option', { name: A_TEAM })).toHaveLength(2);
    expect(view.queryByRole('option', { name: GONE_TEAM })).toBeNull();
    release();
    expect(await view.findByRole('option', { name: OPERATIONS })).toBeInTheDocument();
  });

  it('says when the teams could not be read, naming no team', async () => {
    teamsDown = true;
    const view = renderSidebar();
    await view.findByLabelText(OWNERS);
    expect(await view.findByText('Your teams could not be loaded.')).toBeInTheDocument();
    expect(view.getAllByRole('option', { name: A_TEAM })).toHaveLength(2);
    expect(view.queryByRole('option', { name: GONE_TEAM })).toBeNull();
  });

  it('shows the record’s settings between choosing it and its functions', () => {
    const view = renderSidebar({ settings: <p>The rotation</p> });
    expect(view.getByText('Agent settings')).toBeInTheDocument();
    expect(view.getByText('The rotation')).toBeInTheDocument();
  });

  it('shows the record’s functions that are buttons after the links, and none when there are none', () => {
    const view = renderSidebar({ functions: <button type='button'>Clone it</button> });
    const link = view.getByRole('link', { name: 'New agent' });
    expect(link.compareDocumentPosition(view.getByRole('button', { name: 'Clone it' }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    view.unmount();
    expect(renderSidebar().queryByRole('button', { name: 'Clone it' })).toBeNull();
  });

  it('links each function', () => {
    const view = renderSidebar();
    expect(view.getByRole('link', { name: 'New agent' })).toHaveAttribute('href', '/agents');
    expect(view.getByRole('link', { name: 'Rename or delete' })).toHaveAttribute('href', '#details');
  });

  it('waits while the records load, and says when they could not be', () => {
    const loading = renderSidebar({ records: undefined });
    expect(loading.getByLabelText(PICKER)).toBeDisabled();
    expect(loading.getByRole('option', { name: 'Loading agents…' })).toBeInTheDocument();
    loading.unmount();
    const failed = renderSidebar({ records: undefined, error: new Error('Server unavailable') });
    expect(failed.getByRole('alert')).toHaveTextContent('Your agents could not be loaded.');
    expect(failed.queryByLabelText(PICKER)).toBeNull();
  });
});
