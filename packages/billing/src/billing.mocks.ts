// SPDX-License-Identifier: AGPL-3.0-or-later
// An in-memory cost summary server for the package's tests and stories (never compiled into dist).
// Like the server it is read-only (a write gets 405), it filters a period only with an operator
// (period__eq, period__in; a plain period= is ignored), and it shows each caller only the tenants
// in its scope, answering 404 for a row outside it.
import { http, HttpResponse, type RequestHandler } from 'msw';
import { COST_SUMMARY_ENDPOINT, type CostSummary } from './billingApi';

const HTTP_NOT_FOUND = 404;
const HTTP_METHOD_NOT_ALLOWED = 405;

/** The signed-in user the fixture belongs to, and the team they administer. */
export const FIXTURE_USER = { id: 'user-ada', email: 'ada@example.test', first_name: 'Ada' };
export const FIXTURE_TEAM = { id: 'team-lab', name: 'Analytical Engine Lab' };

/** When the fixture's rows were rolled up. */
const FIXTURE_VERSION = '2026-12-01T09:00:00.000001';

type Bucket = Pick<
  CostSummary,
  'id' | 'tenant_id' | 'provider' | 'ability' | 'period' | 'period_key' | 'total_cost_usd' | 'call_count'
>;

const rolledUp = (bucket: Bucket): CostSummary => ({ ...bucket, created_at: FIXTURE_VERSION, updated_at: null });

/**
 * Two months of the user's own spend and their team's, a day bucket, and a stranger's row the user
 * may not see. The amounts carry more places than cents, as per-call costs do.
 */
export function costSummariesFixture(): CostSummary[] {
  const me = FIXTURE_USER.id;
  const team = FIXTURE_TEAM.id;
  const buckets: Bucket[] = [
    {
      id: 'cs-1',
      tenant_id: me,
      provider: 'openai',
      ability: 'chat',
      period: 'month',
      period_key: '2026-11',
      total_cost_usd: '1.250000',
      call_count: 120,
    },
    {
      id: 'cs-2',
      tenant_id: me,
      provider: 'anthropic',
      ability: 'chat',
      period: 'month',
      period_key: '2026-11',
      total_cost_usd: '0.000125',
      call_count: 1,
    },
    {
      id: 'cs-3',
      tenant_id: team,
      provider: 'openai',
      ability: 'embeddings',
      period: 'month',
      period_key: '2026-11',
      total_cost_usd: '12.5',
      call_count: 3400,
    },
    {
      id: 'cs-4',
      tenant_id: me,
      provider: 'openai',
      ability: 'chat',
      period: 'month',
      period_key: '2026-10',
      total_cost_usd: '0.9',
      call_count: 80,
    },
    {
      id: 'cs-5',
      tenant_id: me,
      provider: 'openai',
      ability: 'chat',
      period: 'day',
      period_key: '2026-11-30',
      total_cost_usd: '0.05',
      call_count: 4,
    },
    {
      id: 'cs-6',
      tenant_id: 'team-elsewhere',
      provider: 'openai',
      ability: 'chat',
      period: 'month',
      period_key: '2026-11',
      total_cost_usd: '99.00',
      call_count: 9000,
    },
  ];
  return buckets.map(rolledUp);
}

export interface BillingStore {
  rows: CostSummary[];
  /** The tenants the caller may read: their own id and the teams they administer. */
  tenants: string[];
}

export const billingFixture = (): BillingStore => ({
  rows: costSummariesFixture(),
  tenants: [FIXTURE_USER.id, FIXTURE_TEAM.id],
});

function matches(row: CostSummary, query: URLSearchParams): boolean {
  const eq = query.get('period__eq');
  const among = query.get('period__in');
  const tenant = query.get('tenant_id');
  const key = query.get('period_key');
  return (
    (eq === null || row.period === eq) &&
    (among === null || among.split(',').includes(row.period)) &&
    (tenant === null || row.tenant_id === tenant) &&
    (key === null || row.period_key === key)
  );
}

/** The user and team routes, and the read-only cost summary routes over `store`. */
export function billingHandlers(store: BillingStore = billingFixture()): RequestHandler[] {
  const visible = (): CostSummary[] => store.rows.filter((candidate) => store.tenants.includes(candidate.tenant_id));
  const refused = (): Response =>
    HttpResponse.json({ detail: 'Cost summaries are read-only' }, { status: HTTP_METHOD_NOT_ALLOWED });
  return [
    http.get('*/v1/user', () => HttpResponse.json({ user: FIXTURE_USER })),
    http.get('*/v1/team', () => HttpResponse.json({ teams: [FIXTURE_TEAM] })),
    http.get(`*${COST_SUMMARY_ENDPOINT}`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      return HttpResponse.json({ cost_summaries: visible().filter((candidate) => matches(candidate, query)) });
    }),
    http.get(`*${COST_SUMMARY_ENDPOINT}/:id`, ({ params: { id } }) => {
      const found = visible().find((candidate) => candidate.id === id);
      return found === undefined
        ? HttpResponse.json({ detail: 'Cost summary not found' }, { status: HTTP_NOT_FOUND })
        : HttpResponse.json({ cost_summary: found });
    }),
    http.post(`*${COST_SUMMARY_ENDPOINT}`, refused),
    http.put(`*${COST_SUMMARY_ENDPOINT}/:id`, refused),
    http.delete(`*${COST_SUMMARY_ENDPOINT}/:id`, refused),
  ];
}
