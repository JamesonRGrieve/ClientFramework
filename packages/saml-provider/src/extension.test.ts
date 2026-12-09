// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { samlProviderExtension as registered } from 'zephyrex/extensions';
import { SERVICE_PROVIDERS_PATH, samlProviderExtension } from './extension';
import { ServiceProvidersPage } from './ServiceProvidersPage';

describe('samlProviderExtension', () => {
  it('is the registered saml_provider extension, with the service providers page and a ROOT-only menu entry', () => {
    expect(samlProviderExtension).toMatchObject({ name: 'saml_provider', displayName: registered.displayName });
    expect(samlProviderExtension.pages).toEqual([{ path: '/saml/service-providers', component: ServiceProvidersPage }]);
    expect(samlProviderExtension.navItems).toEqual([
      { title: 'SAML service providers', url: SERVICE_PROVIDERS_PATH, role: 'root' },
    ]);
  });

  it('keeps its page behind sign-in', () => {
    expect(samlProviderExtension.privateRoutes).toEqual([SERVICE_PROVIDERS_PATH]);
  });
});
