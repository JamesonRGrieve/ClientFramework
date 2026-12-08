// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Entitlement, ENTITLEMENT_PATH } from '../useEntitlement';
import { RequireFeature, UpgradePrompt } from './RequireFeature';
import { fetchFrom } from '@/testing/msw';
import { TestWrapper } from '@/testing/TestWrapper';
import { withSession } from '@/testing/session';

// These hooks read what a session protects: a signed-out page asks nothing (signedOut.test).
let signOut: () => void = () => undefined;
beforeEach(() => {
  signOut = withSession();
});
afterEach(() => {
  signOut();
});

const CONTENT = 'Your calendars, side by side.';
const HTTP_SERVER_ERROR = 500;

const serve = (features: string[]): void => {
  const entitlement: Entitlement = { plan: 'basic', features, limits: {}, seats: 0, seats_given: 0, via_seat_from: null };
  vi.stubGlobal('fetch', vi.fn(fetchFrom([http.get(`*${ENTITLEMENT_PATH}`, () => HttpResponse.json(entitlement))])));
};

const renderGate = (fallback?: string) =>
  render(
    <TestWrapper>
      <RequireFeature feature='calendar_sync' title='Calendar sync' fallback={fallback}>
        <p>{CONTENT}</p>
      </RequireFeature>
    </TestWrapper>,
  );

describe('RequireFeature', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the feature when the plan unlocks it', async () => {
    serve(['calendar_sync']);
    const view = renderGate();
    expect(await view.findByText(CONTENT)).toBeInTheDocument();
  });

  it('offers an upgrade, naming the feature, when the plan lacks it', async () => {
    serve(['map']);
    const view = renderGate();
    const prompt = await view.findByRole('note', { name: 'Upgrade' });
    expect(prompt).toHaveTextContent('A paid plan unlocks calendar sync.');
    expect(view.getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/user/subscribe');
    expect(view.queryByText(CONTENT)).toBeNull();
  });

  it("sends the upgrade to the app's own plans page when it has one", async () => {
    serve([]);
    const view = render(
      <TestWrapper config={{ app: { name: 'Test App', plans: '/plan' } }}>
        <RequireFeature feature='calendar_sync'>
          <p>{CONTENT}</p>
        </RequireFeature>
      </TestWrapper>,
    );
    expect(await view.findByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/plan');
  });

  it('fits the prompt on one line where it repeats', async () => {
    serve([]);
    const view = render(
      <TestWrapper>
        <UpgradePrompt feature='calendar_sync' compact />
      </TestWrapper>,
    );
    const prompt = await view.findByRole('note', { name: 'Upgrade' });
    expect(prompt.tagName).toBe('P');
    expect(view.getByRole('link', { name: 'See plans' })).toHaveAttribute('href', '/user/subscribe');
  });

  it('shows the loading view while the plan loads, then the feature', async () => {
    serve(['calendar_sync']);
    const view = render(
      <TestWrapper>
        <RequireFeature feature='calendar_sync' loading={<p>Loading the page</p>}>
          <p>{CONTENT}</p>
        </RequireFeature>
      </TestWrapper>,
    );
    expect(view.getByText('Loading the page')).toBeInTheDocument();
    expect(await view.findByText(CONTENT)).toBeInTheDocument();
    expect(view.queryByText('Loading the page')).not.toBeInTheDocument();
  });

  it('shows the given fallback instead of the prompt', async () => {
    serve([]);
    const view = renderGate('Locked');
    expect(await view.findByText('Locked')).toBeInTheDocument();
  });

  it('says the plan could not be loaded, rather than loading for ever, and neither shows nor locks the feature', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        fetchFrom([
          http.get(`*${ENTITLEMENT_PATH}`, () =>
            HttpResponse.json({ detail: 'Billing is unavailable' }, { status: HTTP_SERVER_ERROR }),
          ),
        ]),
      ),
    );
    const view = renderGate();
    expect(await view.findByRole('alert')).toHaveTextContent('Your plan could not be loaded.Billing is unavailable');
    expect(view.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(view.queryByText(CONTENT)).toBeNull();
    expect(view.queryByRole('note', { name: 'Upgrade' })).toBeNull();
  });
});
