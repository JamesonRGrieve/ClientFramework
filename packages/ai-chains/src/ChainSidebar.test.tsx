// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRouter } from 'next/navigation.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TestWrapper } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { CHAIN_ID, chainHandlers, chainsFixture } from './chains.mocks';
import { CHAIN_ENDPOINT } from './chainsApi';
import { ChainSidebar } from './ChainSidebar';
import { renderChains } from './testing.mocks';

const HTTP_UNAVAILABLE = 503;

describe('ChainSidebar', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('chooses the chain shown among the user’s, and opens another’s page', async () => {
    const push = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ ...vi.mocked(useRouter)(), push });
    const user = userEvent.setup();
    const view = renderChains(<ChainSidebar chainId={CHAIN_ID} />);
    const picker = view.getByLabelText('Chain');
    await vi.waitFor(() => {
      expect(picker).toHaveValue(CHAIN_ID);
    });
    await user.selectOptions(picker, 'Blank');
    expect(push).toHaveBeenCalledWith('/chains/empty');
  });

  it('links making a chain, changing this one and all of them', () => {
    const view = renderChains(<ChainSidebar chainId={CHAIN_ID} />);
    expect(view.getByRole('link', { name: 'New chain' })).toHaveAttribute('href', '/chains');
    expect(view.getByRole('link', { name: 'Change or delete it' })).toHaveAttribute('href', '#details');
    expect(view.getByRole('link', { name: 'All chains' })).toHaveAttribute('href', '/chains');
  });

  it('says when the chains could not be read, and reads them again', async () => {
    let down = true;
    const answer = fetchFrom(chainHandlers(chainsFixture()));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const request = new Request(input instanceof Request ? input : String(input), init);
        if (down && request.method === 'GET' && new URL(request.url).pathname.endsWith(CHAIN_ENDPOINT)) {
          return Response.json({ detail: 'Server unavailable' }, { status: HTTP_UNAVAILABLE });
        }
        return answer(request);
      }),
    );
    const user = userEvent.setup();
    const view = render(
      <TestWrapper>
        <ChainSidebar chainId={CHAIN_ID} />
      </TestWrapper>,
    );
    expect(await view.findByRole('alert')).toHaveTextContent('Your chains could not be loaded.');
    down = false;
    await user.click(view.getByRole('button', { name: 'Try again' }));
    expect(await view.findByRole('option', { name: 'Blank' })).toBeInTheDocument();
  });
});
