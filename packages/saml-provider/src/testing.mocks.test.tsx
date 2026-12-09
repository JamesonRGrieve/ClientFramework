// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptySamlStore } from './saml.mocks';
import { useServiceProviders } from './samlProviderApi';
import { renderSaml } from './testing.mocks';

function ProviderCount(): string {
  return `${String(useServiceProviders().data?.length ?? 0)} providers`;
}

describe('renderSaml', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders under the Zephyrex test app, answering the service provider routes from the given store', async () => {
    const view = renderSaml(<ProviderCount />);
    expect(await view.findByText('3 providers')).toBeInTheDocument();
  });

  it('serves none from an empty store', async () => {
    const view = renderSaml(<ProviderCount />, emptySamlStore());
    expect(await view.findByText('0 providers')).toBeInTheDocument();
  });
});
