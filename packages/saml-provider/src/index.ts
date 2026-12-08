// SPDX-License-Identifier: AGPL-3.0-or-later
// The client half of the server's saml_provider extension (this server as a SAML 2.0 identity
// provider): the operator's page for the service providers it signs people in to.
export { SERVICE_PROVIDERS_PATH, samlProviderExtension } from './extension';
export {
  acsUrlProblem,
  createServiceProvider,
  deleteServiceProvider,
  EMPTY_FIELDS,
  fieldsOf,
  fieldsProblem,
  MAX_ACS_URLS,
  MAX_ENTITY_ID_LENGTH,
  METADATA_ENDPOINT,
  NAME_ID_FORMATS,
  RELEASABLE_ATTRIBUTES,
  SERVICE_PROVIDER_ENDPOINT,
  ServiceProviderSchema,
  samlProblem,
  setServiceProvidersEnabled,
  updateServiceProvider,
  useServiceProviders,
} from './samlProviderApi';
export type { NameIdFormat, ServiceProvider, ServiceProviderFields } from './samlProviderApi';
export { ServiceProviderForm } from './ServiceProviderForm';
export { CHANGED, CHANGED_ANY, ServiceProvidersPage } from './ServiceProvidersPage';
