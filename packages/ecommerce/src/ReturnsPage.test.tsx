// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { storeFixture } from './ecommerce.mocks';
import { ReturnsPage } from './ReturnsPage';
import { renderStore } from './testing.mocks';

describe('ReturnsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the returns with the order, refund and reason', async () => {
    const view = renderStore(<ReturnsPage />);
    const list = await view.findByRole('list', { name: 'Returns' });
    expect(list).toHaveTextContent('Return R-1 of order 5001');
    expect(list).toHaveTextContent('21.25 CAD');
    expect(list).toHaveTextContent('Chipped');
  });

  it('says No reason given for a return the server holds no reason for', async () => {
    const fixture = storeFixture();
    const view = renderStore(<ReturnsPage />, {
      ...fixture,
      returns: fixture.returns.map((storeReturn) => ({ ...storeReturn, reason: null })),
    });
    const list = await view.findByRole('list', { name: 'Returns' });
    expect(list).toHaveTextContent('Return R-1 of order 5001');
    expect(list).toHaveTextContent('No reason given');
  });

  it('says so when there are no returns', async () => {
    const view = renderStore(<ReturnsPage />, { orders: [], products: [], returns: [] });
    expect(await view.findByText('No returns yet.')).toBeInTheDocument();
  });
});
