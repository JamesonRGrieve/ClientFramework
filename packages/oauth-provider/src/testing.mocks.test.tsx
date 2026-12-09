// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyClientsStore } from './clients.mocks';
import { useOauthClients } from './clientsApi';
import { renderClients } from './testing.mocks';

function AppCount(): string {
  return `${String(useOauthClients().data?.length ?? 0)} apps`;
}

describe('renderClients', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders under the Zephyrex test app, answering the client routes from the given store', async () => {
    const view = renderClients(<AppCount />);
    expect(await view.findByText('2 apps')).toBeInTheDocument();
  });

  it('serves no apps from an empty store', async () => {
    const view = renderClients(<AppCount />, emptyClientsStore());
    expect(await view.findByText('0 apps')).toBeInTheDocument();
  });
});
