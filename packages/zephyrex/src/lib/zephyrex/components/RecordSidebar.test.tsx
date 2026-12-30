// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestWrapper, testConfig } from '@/testing/TestWrapper';
import { RecordSidebar, type RecordSidebarProps, type SwitchableRecord } from './RecordSidebar';

const push = vi.fn();
vi.mock('next/navigation.js', () => ({ useRouter: () => ({ push }), usePathname: () => '/agents/scribe' }));

const SERVER = testConfig.server.baseUrl;
const HTTP_OK = 200;
const PICKER = 'Agent';
const OWNERS = 'Whose agents';

const json = (body: object): Response =>
  new Response(JSON.stringify(body), { status: HTTP_OK, headers: { 'Content-Type': 'application/json' } });

const RECORDS: SwitchableRecord[] = [
  { id: 'scribe', name: 'Scribe', team_id: null },
  { id: 'helper', name: 'Helper' },
  { id: 'clerk', name: 'Clerk', team_id: 'team-ops' },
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
  beforeEach(() => {
    push.mockReset();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: URL | string) => {
        const url = String(input);
        if (url === `${SERVER}/v1/user`) {
          return Promise.resolve(json({ user: { id: 'u-me', email: 'me@example.com' } }));
        }
        if (url === `${SERVER}/v1/team`) {
          return Promise.resolve(json({ teams: [{ id: 'team-ops', name: 'Operations', description: null }] }));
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
    const owners = view.getByLabelText(OWNERS);
    expect(await view.findByRole('option', { name: 'Operations' })).toBeInTheDocument();
    expect(view.getByRole('option', { name: 'A team you can no longer see' })).toBeInTheDocument();
    await user.selectOptions(owners, 'Operations');
    expect(view.getByLabelText(PICKER)).toHaveValue('');
    expect(view.getByRole('option', { name: 'Clerk' })).toBeInTheDocument();
    expect(view.queryByRole('option', { name: 'Helper' })).toBeNull();
    await user.selectOptions(view.getByLabelText(PICKER), 'Clerk');
    expect(push).toHaveBeenCalledWith('/agents/clerk');
  });

  it('starts on the team holding the record shown, and offers no owners when none is a team’s', () => {
    const shown = renderSidebar({ currentId: 'clerk' });
    expect(shown.getByLabelText(OWNERS)).toHaveValue('team-ops');
    expect(shown.getByLabelText(PICKER)).toHaveValue('clerk');
    shown.unmount();
    const own = renderSidebar({ records: RECORDS.slice(0, 2) });
    expect(own.queryByLabelText(OWNERS)).toBeNull();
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
