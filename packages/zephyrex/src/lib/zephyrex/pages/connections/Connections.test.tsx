// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Connections } from './Connections';
import { withSession } from '@/testing/session';
import { TestWrapper } from '@/testing/TestWrapper';

const HTTP_OK = 200;
const HTTP_NOT_FOUND = 404;
const HTTP_UNAVAILABLE = 503;
const CREATED = '2026-12-30T00:00:00Z';
const EMAIL = 'ext-email';
const ROTATIONS_PATH = '/v1/rotation';
const INSTANCES_TABLE = 'Provider instances';
const WORK_SENDGRID = 'Work SendGrid';
const HOME_MAIL = 'Home mail';
const INSTANCES_PATH = '/v1/provider/instance';
const NOT_KNOWN = 'Not known yet';

const json = (body: object, status = HTTP_OK): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const ANSWERS: Partial<Record<string, object>> = {
  '/v1/user': { user: { id: 'u-me', email: 'me@example.com' } },
  '/v1/extension': {
    extensions: [
      { id: EMAIL, name: 'email' },
      { id: 'ext-ai', name: 'ai' },
    ],
  },
  '/v1/ability': {
    abilities: [
      { id: 'ab-send', extension_id: EMAIL, name: 'send' },
      { id: 'ab-inbox', extension_id: EMAIL, name: 'inbox', friendly_name: 'Read the inbox' },
      { id: 'ab-chat', extension_id: 'ext-ai', name: 'chat' },
    ],
  },
  '/v1/provider': {
    providers: [
      { id: 'p-sg', name: 'sendgrid', friendly_name: 'SendGrid' },
      { id: 'p-imap', name: 'imap', friendly_name: 'IMAP' },
      { id: 'p-oai', name: 'openai', friendly_name: 'OpenAI' },
    ],
  },
  '/v1/provider/extension': {
    provider_extensions: [
      { id: 'pe-sg', provider_id: 'p-sg', extension_id: EMAIL },
      { id: 'pe-imap', provider_id: 'p-imap', extension_id: EMAIL },
      { id: 'pe-oai', provider_id: 'p-oai', extension_id: 'ext-ai' },
    ],
  },
  '/v1/extension/ability/provider': {
    provider_extension_abilities: [
      { id: 'pea-sg-send', provider_extension_id: 'pe-sg', ability_id: 'ab-send' },
      { id: 'pea-imap-send', provider_extension_id: 'pe-imap', ability_id: 'ab-send' },
      { id: 'pea-imap-inbox', provider_extension_id: 'pe-imap', ability_id: 'ab-inbox' },
      { id: 'pea-oai-chat', provider_extension_id: 'pe-oai', ability_id: 'ab-chat' },
    ],
  },
  [INSTANCES_PATH]: {
    provider_instances: [
      { id: 'i-sg', name: WORK_SENDGRID, provider_id: 'p-sg', created_at: CREATED },
      { id: 'i-imap', name: HOME_MAIL, provider_id: 'p-imap', model_name: null, created_at: CREATED },
      { id: 'i-oai', name: 'GPT', provider_id: 'p-oai', model_name: 'gpt-5', enabled: false, created_at: CREATED },
    ],
  },
  '/v1/extension/ability/provider/instance': {
    provider_instance_extension_abilities: [
      { id: 'ia-inbox', provider_instance_id: 'i-imap', provider_extension_ability_id: 'pea-imap-inbox', state: true },
    ],
  },
  [ROTATIONS_PATH]: {
    rotations: [
      { id: 'r-mail', name: 'Mail', extension_id: EMAIL, description: 'Outgoing mail, shared out' },
      { id: 'r-ai', name: 'Thinking', extension_id: 'ext-ai' },
    ],
  },
  '/v1/rotation/provider/instance': {
    rotation_provider_instances: [
      { id: 'm1', rotation_id: 'r-mail', provider_instance_id: 'i-sg' },
      { id: 'm2', rotation_id: 'r-mail', provider_instance_id: 'i-imap' },
      { id: 'm3', rotation_id: 'r-ai', provider_instance_id: 'i-oai' },
    ],
  },
};

/** The first cell of each row of the table named `name`. */
const firstCells = (view: ReturnType<typeof render>, name: string): string[] =>
  within(view.getByRole('table', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[0]?.textContent ?? '');

const renderConnections = (): ReturnType<typeof render> =>
  render(
    <TestWrapper>
      <Connections />
    </TestWrapper>,
  );

describe('Connections', () => {
  let signOut: () => void = () => undefined;
  let rotationsDown: boolean;
  /** Paths that answer 503. */
  let down: Set<string>;
  /** While set, the instance read waits on it before answering. */
  let instancesHeld: Promise<void> | null;

  beforeEach(() => {
    signOut = withSession();
    rotationsDown = false;
    down = new Set();
    instancesHeld = null;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: URL | string) => {
        const { pathname } = new URL(String(input));
        if ((pathname === ROTATIONS_PATH && rotationsDown) || down.has(pathname)) {
          return Promise.resolve(json({ detail: 'Server unavailable' }, HTTP_UNAVAILABLE));
        }
        if (pathname === INSTANCES_PATH) {
          await instancesHeld;
        }
        const answer = ANSWERS[pathname];
        return Promise.resolve(answer === undefined ? json({ detail: 'Not found' }, HTTP_NOT_FOUND) : json(answer));
      }),
    );
  });

  afterEach(() => {
    signOut();
    vi.unstubAllGlobals();
  });

  it('lists the providers, the instances and the rotations', async () => {
    const view = renderConnections();
    expect(await view.findByRole('link', { name: 'GPT' })).toBeInTheDocument();
    expect(firstCells(view, 'Providers')).toEqual(['IMAP', 'OpenAI', 'SendGrid']);
    expect(firstCells(view, INSTANCES_TABLE)).toEqual(['GPT', HOME_MAIL, WORK_SENDGRID]);
    expect(firstCells(view, 'Rotations')).toEqual(['MailOutgoing mail, shared out', 'Thinking']);
    const providers = within(view.getByRole('table', { name: 'Providers' }));
    expect(providers.getByRole('cell', { name: 'Read the inbox, send' })).toBeInTheDocument();
    expect(view.getByRole('link', { name: WORK_SENDGRID })).toHaveAttribute('href', '/provider/i-sg');
    expect(view.getByRole('cell', { name: 'gpt-5' })).toBeInTheDocument();
    expect(view.getByRole('cell', { name: 'Turned off' })).toBeInTheDocument();
  });

  it('narrows to an extension, then to one of its abilities', async () => {
    const user = userEvent.setup();
    const view = renderConnections();
    await view.findByRole('link', { name: 'GPT' });
    await user.selectOptions(view.getByLabelText('Extension'), EMAIL);
    expect(firstCells(view, 'Providers')).toEqual(['IMAP', 'SendGrid']);
    expect(firstCells(view, INSTANCES_TABLE)).toEqual([HOME_MAIL, WORK_SENDGRID]);
    expect(firstCells(view, 'Rotations')).toEqual(['MailOutgoing mail, shared out']);
    const abilities = within(view.getByLabelText('Ability')).getAllByRole('option');
    expect(abilities.map((option) => option.textContent)).toEqual(['All abilities', 'Read the inbox', 'send']);

    await user.selectOptions(view.getByLabelText('Ability'), 'ab-inbox');
    expect(firstCells(view, 'Providers')).toEqual(['IMAP']);
    const instances = within(view.getByRole('table', { name: INSTANCES_TABLE }));
    expect(instances.getByRole('columnheader', { name: 'Ability' })).toBeInTheDocument();
    expect(instances.getByRole('cell', { name: 'On for it' })).toBeInTheDocument();
  });

  it('brings the extension along when an ability is chosen first', async () => {
    const user = userEvent.setup();
    const view = renderConnections();
    await view.findByRole('link', { name: 'GPT' });
    await user.selectOptions(view.getByLabelText('Ability'), 'ab-chat');
    expect(view.getByLabelText('Extension')).toHaveValue('ext-ai');
    expect(firstCells(view, INSTANCES_TABLE)).toEqual(['GPT']);
    expect(
      within(view.getByRole('table', { name: INSTANCES_TABLE })).getByRole('cell', { name: 'Off for it' }),
    ).toBeInTheDocument();
  });

  it('narrows to an instance and its rotations, then shows everything again', async () => {
    const user = userEvent.setup();
    const view = renderConnections();
    await view.findByRole('link', { name: 'GPT' });
    await user.selectOptions(view.getByLabelText('Provider instance'), 'i-sg');
    expect(firstCells(view, 'Providers')).toEqual(['SendGrid']);
    const rotations = within(view.getByLabelText('Rotation')).getAllByRole('option');
    expect(rotations.map((option) => option.textContent)).toEqual(['All rotations', 'Mail']);

    await user.click(view.getByRole('button', { name: 'Show everything' }));
    expect(firstCells(view, INSTANCES_TABLE)).toEqual(['GPT', HOME_MAIL, WORK_SENDGRID]);
    expect(view.queryByRole('button', { name: 'Show everything' })).toBeNull();
  });

  it('narrows the instances to a rotation’s', async () => {
    const user = userEvent.setup();
    const view = renderConnections();
    await view.findByRole('link', { name: 'GPT' });
    await user.selectOptions(view.getByLabelText('Rotation'), 'r-mail');
    expect(firstCells(view, INSTANCES_TABLE)).toEqual([HOME_MAIL, WORK_SENDGRID]);
    expect(firstCells(view, 'Providers')).toEqual(['IMAP', 'SendGrid']);
  });

  it('says what failed to load, and still shows the rest', async () => {
    rotationsDown = true;
    const view = renderConnections();
    expect(await view.findByText('The rotations you can use could not be loaded.')).toBeInTheDocument();
    expect(await view.findByRole('link', { name: 'GPT' })).toBeInTheDocument();
    // Without the rotations, whether there are any isn't known; only that list says so.
    expect(view.queryByText('No rotation you can use takes these in.')).toBeNull();
    expect(view.getByText(NOT_KNOWN)).toBeInTheDocument();
  });

  it('says nothing is there only once the reads behind it have answered', async () => {
    let release: () => void = () => undefined;
    instancesHeld = new Promise((resolve) => {
      release = resolve;
    });
    const view = renderConnections();
    expect(await view.findByRole('cell', { name: 'IMAP' })).toBeInTheDocument();
    expect(view.queryByText('No provider instance you can use is here.')).toBeNull();
    expect(view.getAllByText(NOT_KNOWN).length).toBeGreaterThan(0);
    release();
    expect(await view.findByRole('link', { name: 'GPT' })).toBeInTheDocument();
    expect(view.queryByText(NOT_KNOWN)).toBeNull();
  });

  it('says a cell is not known while the read behind it failed', async () => {
    const user = userEvent.setup();
    down = new Set(['/v1/provider', '/v1/extension/ability/provider/instance']);
    const view = renderConnections();
    expect(await view.findByText('The providers could not be loaded.')).toBeInTheDocument();
    await view.findByRole('link', { name: 'GPT' });
    const instances = within(view.getByRole('table', { name: INSTANCES_TABLE }));
    // No provider read: not "a provider you can no longer see".
    expect(instances.getAllByRole('cell', { name: NOT_KNOWN })).toHaveLength(3);
    expect(instances.queryByText('A provider you can no longer see')).toBeNull();
    await user.selectOptions(view.getByLabelText('Ability'), 'ab-chat');
    // No instance-ability read: not "off for it".
    expect(within(view.getByRole('table', { name: INSTANCES_TABLE })).queryByText('Off for it')).toBeNull();
  });

  // Each cell list is found through a link read; while that read failed, the list isn't known to be empty.
  it.each([
    ['/v1/provider/extension', 'Which extensions each provider supports', 'Providers', 1, 'None you can see'],
    ['/v1/extension/ability/provider', 'Which abilities each provider offers', 'Providers', 2, 'None you can see'],
    ['/v1/rotation/provider/instance', 'The instances in those rotations', 'Rotations', 2, 'No instance you can see'],
  ])('says a list in a cell is not known while %s failed', async (path, problem, table, column, empty) => {
    down = new Set([path]);
    const view = renderConnections();
    expect(await view.findByText(`${problem} could not be loaded.`)).toBeInTheDocument();
    await view.findByRole('link', { name: 'GPT' });
    const cells = within(view.getByRole('table', { name: table }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell')[column]?.textContent);
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.every((cell) => cell === NOT_KNOWN)).toBe(true);
    expect(within(view.getByRole('table', { name: table })).queryByText(empty)).toBeNull();
  });
});
