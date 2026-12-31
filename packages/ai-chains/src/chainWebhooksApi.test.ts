// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZephyrexClient } from 'zephyrex';
import { loaded, TestWrapper, testConfig } from 'zephyrex/testing';
import { type Call, rowOf, writesOf } from 'zephyrex/testing/msw';
import { CHAIN_ID, chainsFixture, FIXTURE_VERSION, shownSecret } from './chains.mocks';
import {
  createChainWebhook,
  fireWebhookPath,
  newChainWebhookSecret,
  useChainWebhookActions,
  useChainWebhooks,
} from './chainWebhooksApi';
import { recordCalls } from './testing.mocks';

const client = new ZephyrexClient({ baseUrl: testConfig.server.baseUrl });
const LOADED = `"${FIXTURE_VERSION}"`;

describe('the chain webhooks API', () => {
  let store = chainsFixture();
  let calls: Call[] = [];

  beforeEach(() => {
    store = chainsFixture();
    calls = recordCalls(store);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the webhooks that start a chain, and those that ask a prompt', async () => {
    const forChain = await loaded(() => useChainWebhooks({ kind: 'chain', id: CHAIN_ID }));
    expect(forChain.map(({ id }) => id)).toEqual(['wh-digest']);
    const forPrompt = await loaded(() => useChainWebhooks({ kind: 'prompt', id: 'brief' }));
    expect(forPrompt.map(({ id }) => id)).toEqual(['wh-brief']);
    const asked = calls.map(({ url }) => new URL(url).searchParams);
    expect(asked.map((query) => [query.get('chain_id'), query.get('prompt_id')])).toEqual([
      [CHAIN_ID, null],
      [null, 'brief'],
    ]);
  });

  it('makes a webhook naming what it starts, shows a new secret once, and guards each change by the row as loaded', async () => {
    await expect(
      createChainWebhook(client, { kind: 'prompt', id: 'brief' }, { name: 'Shop form', enabled: true }),
    ).resolves.toMatchObject({ id: 'chain_webhook-1', prompt_id: 'brief', chain_id: null, fire_count: 0 });
    await expect(newChainWebhookSecret(client, 'wh-digest')).resolves.toEqual({
      webhook_id: 'wh-digest',
      secret: shownSecret('wh-digest'),
      timestamp_header: 'X-Zephyrex-Timestamp',
      signature_header: 'X-Zephyrex-Signature',
    });
    const actions = renderHook(() => useChainWebhookActions(), { wrapper: TestWrapper }).result;
    await expect(
      actions.current.update.save(rowOf(store.webhooks, 'wh-digest'), { enabled: false, fire_count: 9 }),
    ).resolves.toBe(true);
    await expect(actions.current.remove.save(rowOf(store.webhooks, 'wh-brief'), {})).resolves.toBe(true);
    expect(writesOf(calls)).toEqual([
      ['POST', '/v1/chain-webhook', '{"chain_webhook":{"name":"Shop form","enabled":true,"prompt_id":"brief"}}', null],
      ['POST', '/v1/chain-webhook/wh-digest/secret', '{}', null],
      ['PUT', '/v1/chain-webhook/wh-digest', '{"chain_webhook":{"enabled":false}}', LOADED],
      ['DELETE', '/v1/chain-webhook/wh-brief', undefined, LOADED],
    ]);
  });

  it('gives where a webhook is called, its id escaped', () => {
    expect(fireWebhookPath('a b')).toBe('/v1/chain-webhook/a%20b/fire');
  });
});
