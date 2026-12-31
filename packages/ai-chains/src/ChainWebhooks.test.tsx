// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nth, TestWrapper } from 'zephyrex/testing';
import { fetchFrom, rowOf } from 'zephyrex/testing/msw';
import { CHAIN_ID, chainHandlers, chainsFixture, shownSecret } from './chains.mocks';
import { ChainWebhooks, PromptWebhooksSlot } from './ChainWebhooks';
import { CHAIN_WEBHOOK_ENDPOINT } from './chainWebhooksApi';
import { renderChains } from './testing.mocks';

const CHAIN = { kind: 'chain', id: CHAIN_ID } as const;
const MAKE = 'Make webhook';
const WHAT_CALLS_IT = 'What calls it (optional)';
const OLD_SECRET_STOPS = /The secret it had before no longer works/;
const NEVER_AGAIN = /never shown again\./;
/** A secret that could not be made, as a server that is down answers. */
const HTTP_UNAVAILABLE = 503;

describe('ChainWebhooks', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the chain’s webhooks: what calls each, where, and how often it started the chain', async () => {
    const view = renderChains(<ChainWebhooks target={CHAIN} />);
    const items = within(await view.findByRole('list', { name: 'Webhooks' })).getAllByRole('listitem');
    expect(items).toHaveLength(1);
    const only = nth(items, 0);
    expect(only).toHaveTextContent('Nightly import');
    expect(only).toHaveTextContent('POST to /v1/chain-webhook/wh-digest/fire on the server');
    expect(only).toHaveTextContent(/Called 3 times, last /);
    expect(view.getByText(/A call’s JSON object is the run’s inputs\./)).toBeInTheDocument();
  });

  it('switches a webhook off, and deletes one', async () => {
    const store = chainsFixture();
    const user = userEvent.setup();
    const view = renderChains(<ChainWebhooks target={CHAIN} />, store);
    await user.click(await view.findByLabelText('On'));
    await vi.waitFor(() => {
      expect(rowOf(store.webhooks, 'wh-digest').enabled).toBe(false);
    });
    expect(await view.findByText(/Off: its calls start nothing\./)).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: 'Delete' }));
    await vi.waitFor(() => {
      expect(store.webhooks.map(({ id }) => id)).toEqual(['wh-brief']);
    });
  });

  it('shows a webhook’s new secret once, with how a caller signs', async () => {
    const user = userEvent.setup();
    const view = renderChains(<ChainWebhooks target={CHAIN} />);
    await user.click(await view.findByRole('button', { name: 'New signing secret' }));
    const shown = await view.findByRole('status');
    expect(shown).toHaveTextContent(NEVER_AGAIN);
    expect(shown).toHaveTextContent(shownSecret('wh-digest'));
    expect(shown).toHaveTextContent(/Callers send X-Zephyrex-Timestamp .* and X-Zephyrex-Signature/);
    expect(shown).toHaveTextContent(OLD_SECRET_STOPS);
  });

  it('makes a webhook for the chain and gives it its first secret at once', async () => {
    const store = chainsFixture();
    const user = userEvent.setup();
    const view = renderChains(<ChainWebhooks target={CHAIN} />, store);
    await user.type(await view.findByLabelText(WHAT_CALLS_IT), '  Shop form ');
    await user.click(view.getByRole('button', { name: MAKE }));
    const form = view.getByRole('form', { name: 'New webhook' });
    const shown = await within(form).findByRole('status');
    expect(shown).toHaveTextContent(shownSecret('chain_webhook-1'));
    expect(shown).not.toHaveTextContent(OLD_SECRET_STOPS);
    expect(store.webhooks.at(-1)).toMatchObject({ chain_id: CHAIN_ID, prompt_id: null, name: 'Shop form', enabled: true });
    expect(view.getByLabelText(WHAT_CALLS_IT)).toHaveValue('');
  });

  it('says a webhook made without its first secret was made, and how to give it one', async () => {
    const store = chainsFixture();
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(
        fetchFrom([
          http.post(`*${CHAIN_WEBHOOK_ENDPOINT}/:id/secret`, () =>
            HttpResponse.json({ detail: 'Server unavailable' }, { status: HTTP_UNAVAILABLE }),
          ),
          ...chainHandlers(store),
        ]),
      ),
    );
    const view = render(
      <TestWrapper>
        <ChainWebhooks target={CHAIN} />
      </TestWrapper>,
    );
    await user.click(await view.findByRole('button', { name: MAKE }));
    expect(
      await view.findByText(
        'The webhook was made, but its secret wasn’t, so it refuses every call: give it one with “New signing secret” in its row.',
      ),
    ).toBeInTheDocument();
    expect(store.webhooks.at(-1)).toMatchObject({ id: 'chain_webhook-1', chain_id: CHAIN_ID });
    expect(view.queryByText(NEVER_AGAIN)).toBeNull();
  });

  it('says when nothing outside starts it', async () => {
    const view = renderChains(<ChainWebhooks target={CHAIN} />, { ...chainsFixture(), webhooks: [] });
    expect(await view.findByText('No webhooks: nothing outside starts it.')).toBeInTheDocument();
  });
});

describe('PromptWebhooksSlot', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the webhooks that ask the page’s prompt, an unnamed one as such', async () => {
    const view = renderChains(<PromptWebhooksSlot pageProps={{ promptId: 'brief' }} />);
    expect(await view.findByRole('heading', { name: 'Webhooks' })).toBeInTheDocument();
    const items = within(await view.findByRole('list', { name: 'Webhooks' })).getAllByRole('listitem');
    expect(items).toHaveLength(1);
    expect(nth(items, 0)).toHaveTextContent(/^Unnamed webhookOn.*Off: its calls start nothing\./);
    expect(view.getByText(/gives the prompt’s variables their values/)).toBeInTheDocument();
  });

  it('shows nothing on a page that gives no prompt', () => {
    const view = renderChains(<PromptWebhooksSlot pageProps={{}} />);
    expect(view.queryByRole('heading', { name: 'Webhooks' })).toBeNull();
  });
});
