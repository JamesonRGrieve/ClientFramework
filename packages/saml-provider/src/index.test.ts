// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/saml-provider', () => {
  it('publishes the service providers page, its form, their API and the extension that mounts them', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'CHANGED',
        'CHANGED_ANY',
        'EMPTY_FIELDS',
        'MAX_ACS_URLS',
        'MAX_ENTITY_ID_LENGTH',
        'METADATA_ENDPOINT',
        'NAME_ID_FORMATS',
        'RELEASABLE_ATTRIBUTES',
        'SERVICE_PROVIDERS_PATH',
        'SERVICE_PROVIDER_ENDPOINT',
        'ServiceProviderForm',
        'ServiceProviderSchema',
        'ServiceProvidersPage',
        'acsUrlProblem',
        'createServiceProvider',
        'deleteServiceProvider',
        'fieldsOf',
        'fieldsProblem',
        'samlProblem',
        'samlProviderExtension',
        'setServiceProvidersEnabled',
        'updateServiceProvider',
        'useServiceProviders',
      ].sort(),
    );
    expect(published.SERVICE_PROVIDER_ENDPOINT).toBe('/v1/saml_provider/service_provider');
    expect(published.METADATA_ENDPOINT).toBe('/v1/saml_provider/metadata');
  });
});
