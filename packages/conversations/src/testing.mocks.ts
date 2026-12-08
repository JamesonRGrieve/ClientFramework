// SPDX-License-Identifier: AGPL-3.0-or-later
// The package's component-test helper (never compiled into dist).
import { render, type RenderResult } from '@testing-library/react';
import { createElement, type ReactElement } from 'react';
import { onTestFinished, vi } from 'vitest';
import { TestWrapper, withSession } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { conversationHandlers, type ConversationStore, conversationsFixture } from './conversations.mocks';

/**
 * Renders `ui` under the Zephyrex test app, signed in for the test (the pages ask who the user is
 * and who their teammates are), its requests answered by the conversation routes over `store`.
 */
export function renderConversations(ui: ReactElement, store: ConversationStore = conversationsFixture()): RenderResult {
  onTestFinished(withSession());
  vi.stubGlobal('fetch', vi.fn(fetchFrom(conversationHandlers(store))));
  return render(createElement(TestWrapper, null, ui));
}

/** A read that fails as a server that is down answers it. */
const HTTP_UNAVAILABLE = 503;

/**
 * Renders `ui` as `renderConversations` does, except that every read (GET) of `route` fails with a 503
 * until `recover()` is called; from then on the conversation routes over `store` answer it too.
 */
export function renderConversationsFailing(
  ui: ReactElement,
  route: string,
  store: ConversationStore = conversationsFixture(),
): { view: RenderResult; recover: () => void } {
  onTestFinished(withSession());
  let down = true;
  const answer = fetchFrom(conversationHandlers(store));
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
