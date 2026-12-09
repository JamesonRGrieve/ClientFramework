// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
// Signed out, the world's stream is never opened: it waits for a session.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeEventSource, TestWrapper, withoutSession } from 'zephyrex/testing';
import { useWorldEvents } from './worldEvents';

const HTTP_OK = 200;

describe('a signed-out page', () => {
  let fake: ReturnType<typeof fakeEventSource>;
  let signIn: () => void;

  beforeEach(() => {
    // The test setup signs every test in; this reads as a signed-out visitor.
    signIn = withoutSession();
    fake = fakeEventSource();
    vi.stubGlobal('EventSource', fake.EventSource);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.resolve(new Response('{}', { status: HTTP_OK }))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    signIn();
  });

  it('opens no stream through useWorldEvents', async () => {
    const { result } = renderHook(() => useWorldEvents('solenne'), { wrapper: TestWrapper });
    await act(async () => Promise.resolve());
    expect(fake.opened).toHaveLength(0);
    expect(result.current.status).toBe('off');
  });
});
