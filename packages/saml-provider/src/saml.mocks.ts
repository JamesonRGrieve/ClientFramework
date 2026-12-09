// SPDX-License-Identifier: AGPL-3.0-or-later
// The saml_provider service provider routes over a store, answered as the server answers them, for
// the tests and the stories: CRUD held to each row's version, the batch PUT that refuses every target
// when one is stale, a duplicate entity ID refused, and ROOT's alone (403 for anyone else).
import { http, HttpResponse, type RequestHandler } from 'msw';
import { etagOf } from 'zephyrex';
import { restTable, versionStamp } from 'zephyrex/testing/msw';
import { z } from 'zod';
import { SERVICE_PROVIDER_ENDPOINT, type ServiceProvider, ServiceProviderSchema } from './samlProviderApi';

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_PRECONDITION_FAILED = 412;

export const FIXTURE_VERSION = '2026-11-02T09:00:00.000001';
export const WIKI_ID = 'sp-wiki';
export const PAYROLL_ID = 'sp-payroll';
export const OLD_CRM_ID = 'sp-old-crm';
export const WIKI_ENTITY_ID = 'https://wiki.example.com/saml';
export const FORBIDDEN_DETAIL = 'SAML service providers are managed by the administrator';
export const TEST_CERTIFICATE = '-----BEGIN CERTIFICATE-----\nMIIBfixture\n-----END CERTIFICATE-----';

export interface SamlStore {
  providers: ServiceProvider[];
  /** Whether the requester is the operator (ROOT): every route refuses anyone else. */
  root: boolean;
  /** How many batch changes went through. */
  batches: number;
}

/** What sets one fixture SP apart: its id, name and entity ID, and any field it holds otherwise. */
type ProviderFields = Partial<ServiceProvider> & Pick<ServiceProvider, 'id' | 'name' | 'entity_id'>;

const provider = (fields: ProviderFields): ServiceProvider => ({
  acs_urls: [`${fields.entity_id}/acs`],
  certificate: null,
  require_signed_requests: false,
  encrypt_assertions: false,
  name_id_format: 'persistent',
  released_attributes: ['email'],
  allow_idp_initiated: false,
  enabled: true,
  created_at: FIXTURE_VERSION,
  updated_at: FIXTURE_VERSION,
  ...fields,
});

/** Three SPs, as ROOT sees them: the wiki, payroll (signed requests, a certificate) and an old CRM, turned off. */
export function samlFixture(): SamlStore {
  return {
    providers: [
      provider({ id: WIKI_ID, name: 'Wiki', entity_id: WIKI_ENTITY_ID }),
      provider({
        id: PAYROLL_ID,
        name: 'Payroll',
        entity_id: 'https://payroll.example.com/sp',
        certificate: TEST_CERTIFICATE,
        require_signed_requests: true,
        released_attributes: ['email', 'first_name', 'last_name'],
      }),
      provider({ id: OLD_CRM_ID, name: 'Old CRM', entity_id: 'https://crm.example.com/saml', enabled: false }),
    ],
    root: true,
    batches: 0,
  };
}

export const emptySamlStore = (): SamlStore => ({ ...samlFixture(), providers: [] });

/** The SP `id` in `store`; a test naming one that isn't there is a mistake in it. */
export function providerOf(store: SamlStore, id: string): ServiceProvider {
  const found = store.providers.find((row) => row.id === id);
  if (found === undefined) {
    throw new Error(`No service provider ${id} in the fixture`);
  }
  return found;
}

const CreateSchema = z.object({ saml_service_provider: z.object({ entity_id: z.string() }) });
const BatchSchema = z.object({
  saml_service_provider: z.record(z.string(), z.json()),
  target_ids: z.array(z.object({ id: z.string(), if_match: z.string() })),
});

/** The service provider routes over `store`. */
export function samlHandlers(store: SamlStore): RequestHandler[] {
  return [
    // ROOT's alone, on every route: anyone else is refused before the route runs.
    http.all(`*${SERVICE_PROVIDER_ENDPOINT}*`, () =>
      store.root ? undefined : HttpResponse.json({ detail: FORBIDDEN_DETAIL }, { status: HTTP_FORBIDDEN }),
    ),
    http.post(`*${SERVICE_PROVIDER_ENDPOINT}`, async ({ request }) => {
      const sent = CreateSchema.parse(await request.clone().json()).saml_service_provider;
      const taken = store.providers.some((row) => row.entity_id === sent.entity_id);
      return taken
        ? HttpResponse.json({ detail: `'${sent.entity_id}' is already registered` }, { status: HTTP_CONFLICT })
        : undefined;
    }),
    http.put(`*${SERVICE_PROVIDER_ENDPOINT}`, async ({ request }) => {
      const sent = BatchSchema.parse(await request.json());
      const targets = sent.target_ids.map((target) => ({
        target,
        row: store.providers.find((row) => row.id === target.id),
      }));
      if (targets.some(({ row }) => row === undefined)) {
        return HttpResponse.json({ detail: 'Not found' }, { status: HTTP_NOT_FOUND });
      }
      // One stale target refuses the batch: nothing is written.
      if (targets.some(({ target, row }) => row === undefined || target.if_match !== etagOf(row))) {
        return HttpResponse.json(
          { detail: 'A record changed since you loaded it.' },
          { status: HTTP_PRECONDITION_FAILED },
        );
      }
      const ids = new Set(sent.target_ids.map((target) => target.id));
      store.providers = store.providers.map((row) =>
        ids.has(row.id)
          ? ServiceProviderSchema.parse({ ...row, ...sent.saml_service_provider, updated_at: versionStamp() })
          : row,
      );
      store.batches += 1;
      return HttpResponse.json({ saml_service_providers: store.providers.filter((row) => ids.has(row.id)) });
    }),
    ...restTable({
      rows: () => store.providers,
      set: (rows) => {
        store.providers = rows;
      },
      schema: ServiceProviderSchema,
      endpoint: SERVICE_PROVIDER_ENDPOINT,
      single: 'saml_service_provider',
      plural: 'saml_service_providers',
      filters: [],
    }),
  ];
}
