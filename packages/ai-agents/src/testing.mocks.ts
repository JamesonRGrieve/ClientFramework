// SPDX-License-Identifier: AGPL-3.0-or-later
// The package's test helpers (never compiled into dist).
import { render, type RenderResult } from '@testing-library/react';
import { createElement, type ReactElement } from 'react';
import { vi } from 'vitest';
import { TestWrapper } from 'zephyrex/testing';
import { type Call, fetchFrom, recordingFetch } from 'zephyrex/testing/msw';
import { accountHandlers, accountsFixture, type AccountsStore } from './agentAccounts.mocks';
import { agentHandlers, agentsFixture, type AgentStore } from './agents.mocks';
import { rulesFixture, rulesHandlers, type RulesStore } from './extensionRules.mocks';

/** Renders `ui` under the Zephyrex test app, its requests answered by the agent routes over `store`. */
export function renderAgents(ui: ReactElement, store: AgentStore = agentsFixture()): RenderResult {
  vi.stubGlobal('fetch', vi.fn(fetchFrom(agentHandlers(store))));
  return render(createElement(TestWrapper, null, ui));
}

/** A read that fails as a server that is down answers it. */
const HTTP_UNAVAILABLE = 503;

/**
 * Renders `ui` as `renderAgents` does, except that every read (GET) of `route` fails with a 503 until
 * `recover()` is called; from then on the agent routes over `store` answer it too.
 */
export function renderAgentsFailing(
  ui: ReactElement,
  route: string,
  store: AgentStore = agentsFixture(),
): { view: RenderResult; recover: () => void } {
  let down = true;
  const answer = fetchFrom(agentHandlers(store));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const request = new Request(input instanceof Request ? input : String(input), init);
      if (down && request.method === 'GET' && new URL(request.url).pathname.endsWith(route)) {
        return Response.json({ detail: 'Server unavailable' }, { status: HTTP_UNAVAILABLE });
      }
      return answer(request);
    }),
  );
  return {
    view: render(createElement(TestWrapper, null, ui)),
    recover: (): void => {
      down = false;
    },
  };
}

/** Answers every request from the agent routes over `store`, recording each into the list returned. */
export function recordCalls(store: AgentStore): Call[] {
  const recorded = recordingFetch(agentHandlers(store));
  vi.stubGlobal('fetch', vi.fn(recorded.fetch));
  return recorded.calls;
}

/** Renders `ui` under the Zephyrex test app, its requests answered by the extension rules server over `store`. */
export function renderRules(ui: ReactElement, store: RulesStore = rulesFixture()): RenderResult {
  vi.stubGlobal('fetch', vi.fn(fetchFrom(rulesHandlers(store))));
  return render(createElement(TestWrapper, null, ui));
}

/** Renders `ui` under the Zephyrex test app, its requests answered by the outside accounts server over `store`. */
export function renderAccounts(ui: ReactElement, store: AccountsStore = accountsFixture()): RenderResult {
  vi.stubGlobal('fetch', vi.fn(fetchFrom(accountHandlers(store))));
  return render(createElement(TestWrapper, null, ui));
}
