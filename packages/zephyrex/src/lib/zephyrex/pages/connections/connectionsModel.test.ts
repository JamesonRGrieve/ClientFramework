// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import {
  abilityLabel,
  chooseConnection,
  type ConnectionsCatalog,
  type ConnectionSelection,
  NO_CONNECTION_SELECTION,
  scopeConnections,
} from './connectionsModel';

const CREATED = '2026-12-30T00:00:00Z';
const EMAIL = 'ext-email';
const AI_EXTENSION = 'ext-ai';
const READ_INBOX = 'Read the inbox';
const WORK_SENDGRID = 'Work SendGrid';
const SPARE_MAIL = 'Spare mail';

const CATALOG: ConnectionsCatalog = {
  extensions: [
    { id: EMAIL, name: 'email' },
    { id: AI_EXTENSION, name: 'ai' },
  ],
  abilities: [
    { id: 'ab-send', extension_id: EMAIL, name: 'send' },
    { id: 'ab-inbox', extension_id: EMAIL, name: 'inbox', friendly_name: READ_INBOX },
    { id: 'ab-chat', extension_id: AI_EXTENSION, name: 'chat' },
  ],
  providers: [
    { id: 'p-sg', name: 'sendgrid', friendly_name: 'SendGrid' },
    { id: 'p-imap', name: 'imap' },
    { id: 'p-oai', name: 'openai' },
  ],
  providerExtensions: [
    { id: 'pe-sg', provider_id: 'p-sg', extension_id: EMAIL },
    { id: 'pe-imap', provider_id: 'p-imap', extension_id: EMAIL },
    { id: 'pe-oai', provider_id: 'p-oai', extension_id: AI_EXTENSION },
  ],
  providerAbilities: [
    { id: 'pea-sg-send', provider_extension_id: 'pe-sg', ability_id: 'ab-send' },
    { id: 'pea-imap-send', provider_extension_id: 'pe-imap', ability_id: 'ab-send' },
    { id: 'pea-imap-inbox', provider_extension_id: 'pe-imap', ability_id: 'ab-inbox' },
    { id: 'pea-oai-chat', provider_extension_id: 'pe-oai', ability_id: 'ab-chat' },
  ],
  instances: [
    { id: 'i-sg', name: WORK_SENDGRID, provider_id: 'p-sg', created_at: CREATED },
    { id: 'i-imap', name: 'Home mail', provider_id: 'p-imap', created_at: CREATED },
    { id: 'i-oai', name: 'GPT', provider_id: 'p-oai', enabled: false, created_at: CREATED },
  ],
  instanceAbilities: [
    { id: 'ia-inbox', provider_instance_id: 'i-imap', provider_extension_ability_id: 'pea-imap-inbox', state: true },
    { id: 'ia-send', provider_instance_id: 'i-imap', provider_extension_ability_id: 'pea-imap-send', state: false },
  ],
  rotations: [
    { id: 'r-mail', name: 'Mail', extension_id: EMAIL },
    { id: 'r-ai', name: 'Thinking', extension_id: AI_EXTENSION },
    { id: 'r-spare', name: SPARE_MAIL, extension_id: EMAIL },
  ],
  members: [
    { id: 'm1', rotation_id: 'r-mail', provider_instance_id: 'i-sg' },
    { id: 'm2', rotation_id: 'r-mail', provider_instance_id: 'i-imap' },
    { id: 'm3', rotation_id: 'r-ai', provider_instance_id: 'i-oai' },
  ],
};

const scope = (selection: Partial<ConnectionSelection>): ReturnType<typeof scopeConnections> =>
  scopeConnections(CATALOG, { ...NO_CONNECTION_SELECTION, ...selection });

const providerNames = (scoped: ReturnType<typeof scopeConnections>): string[] =>
  scoped.providers.map(({ provider }) => provider.name);
const instanceNames = (scoped: ReturnType<typeof scopeConnections>): string[] =>
  scoped.instances.map(({ instance }) => instance.name);
const rotationNames = (scoped: ReturnType<typeof scopeConnections>): string[] =>
  scoped.rotations.map(({ rotation }) => rotation.name);

describe('scopeConnections', () => {
  it('lists everything, by name, while nothing is chosen', () => {
    const scoped = scope({});
    expect(providerNames(scoped)).toEqual(['imap', 'openai', 'sendgrid']);
    expect(instanceNames(scoped)).toEqual(['GPT', 'Home mail', WORK_SENDGRID]);
    expect(rotationNames(scoped)).toEqual(['Mail', SPARE_MAIL, 'Thinking']);
    expect(scoped.options.abilities.map(({ name }) => name)).toEqual(['chat', 'inbox', 'send']);
    expect(scoped.instances.every(({ abilityOn }) => abilityOn === null)).toBe(true);
  });

  it('says which extensions and abilities each provider brings', () => {
    const imap = scope({}).providers.find(({ provider }) => provider.id === 'p-imap');
    expect(imap?.extensions.map(({ name }) => name)).toEqual(['email']);
    expect(imap?.abilities.map(({ name }) => name)).toEqual(['inbox', 'send']);
  });

  it('narrows to an extension: its abilities, the providers serving it, their instances, its rotations', () => {
    const scoped = scope({ extensionId: EMAIL });
    expect(scoped.options.abilities.map(({ name }) => name)).toEqual(['inbox', 'send']);
    expect(providerNames(scoped)).toEqual(['imap', 'sendgrid']);
    expect(instanceNames(scoped)).toEqual(['Home mail', WORK_SENDGRID]);
    // Spare mail has no instance yet, but it was made for email.
    expect(rotationNames(scoped)).toEqual(['Mail', SPARE_MAIL]);
  });

  it('narrows to an ability: only the providers offering it, and whether it is on for each instance', () => {
    const inbox = scope({ extensionId: EMAIL, abilityId: 'ab-inbox' });
    expect(providerNames(inbox)).toEqual(['imap']);
    expect(inbox.instances.map(({ instance, abilityOn }) => [instance.name, abilityOn])).toEqual([['Home mail', true]]);
    expect(rotationNames(inbox)).toEqual(['Mail']);

    // A row turned off, and no row at all, both mean off.
    const send = scope({ extensionId: EMAIL, abilityId: 'ab-send' });
    expect(send.instances.map(({ instance, abilityOn }) => [instance.name, abilityOn])).toEqual([
      ['Home mail', false],
      [WORK_SENDGRID, false],
    ]);
  });

  it('narrows the providers to an instance’s own, and offers the rotations it is in', () => {
    const scoped = scope({ instanceId: 'i-sg' });
    expect(providerNames(scoped)).toEqual(['sendgrid']);
    expect(instanceNames(scoped)).toEqual([WORK_SENDGRID]);
    expect(scoped.options.instances.map(({ name }) => name)).toEqual(['GPT', 'Home mail', WORK_SENDGRID]);
    expect(scoped.options.rotations.map(({ name }) => name)).toEqual(['Mail']);
  });

  it('narrows the instances and providers to a rotation’s members', () => {
    const thinking = scope({ rotationId: 'r-ai' });
    expect(rotationNames(thinking)).toEqual(['Thinking']);
    expect(instanceNames(thinking)).toEqual(['GPT']);
    expect(providerNames(thinking)).toEqual(['openai']);
    const mail = scope({ extensionId: EMAIL, rotationId: 'r-mail' });
    expect(mail.rotations[0]?.instances.map(({ name }) => name)).toEqual(['Home mail', WORK_SENDGRID]);
  });

  it('skips members whose instance the user can no longer see', () => {
    const scoped = scopeConnections(
      { ...CATALOG, members: [...CATALOG.members, { id: 'm4', rotation_id: 'r-ai', provider_instance_id: 'i-gone' }] },
      NO_CONNECTION_SELECTION,
    );
    expect(scoped.rotations.find(({ rotation }) => rotation.id === 'r-ai')?.instances.map(({ id }) => id)).toEqual([
      'i-oai',
    ]);
  });
});

describe('chooseConnection', () => {
  it('brings an ability’s extension with it', () => {
    expect(chooseConnection(CATALOG, NO_CONNECTION_SELECTION, { abilityId: 'ab-chat' })).toEqual({
      ...NO_CONNECTION_SELECTION,
      extensionId: AI_EXTENSION,
      abilityId: 'ab-chat',
    });
  });

  it('drops the levels below that the new extension does not offer', () => {
    const chosen: ConnectionSelection = {
      extensionId: EMAIL,
      abilityId: 'ab-inbox',
      instanceId: 'i-imap',
      rotationId: 'r-mail',
    };
    expect(chooseConnection(CATALOG, chosen, { extensionId: AI_EXTENSION })).toEqual({
      ...NO_CONNECTION_SELECTION,
      extensionId: AI_EXTENSION,
    });
    // All extensions keeps the instance and rotation, which any extension allows, but not the ability.
    expect(chooseConnection(CATALOG, chosen, { extensionId: null })).toEqual({
      ...NO_CONNECTION_SELECTION,
      instanceId: 'i-imap',
      rotationId: 'r-mail',
    });
  });

  it('drops a rotation the new instance is not in', () => {
    const chosen = { ...NO_CONNECTION_SELECTION, instanceId: 'i-sg', rotationId: 'r-mail' };
    expect(chooseConnection(CATALOG, chosen, { instanceId: 'i-oai' })).toEqual({
      ...NO_CONNECTION_SELECTION,
      instanceId: 'i-oai',
    });
  });

  it('keeps a choice that still fits', () => {
    const chosen = { ...NO_CONNECTION_SELECTION, extensionId: EMAIL, instanceId: 'i-sg' };
    expect(chooseConnection(CATALOG, chosen, { abilityId: 'ab-send' })).toEqual({ ...chosen, abilityId: 'ab-send' });
  });
});

describe('abilityLabel', () => {
  it('prefers the friendly name', () => {
    expect(abilityLabel({ id: 'a', extension_id: EMAIL, name: 'inbox', friendly_name: READ_INBOX })).toBe(READ_INBOX);
    expect(abilityLabel({ id: 'a', extension_id: EMAIL, name: 'inbox', friendly_name: '' })).toBe('inbox');
  });
});
