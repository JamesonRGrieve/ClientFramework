// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useOnline } from './useOnline';

/** Go offline or online as a browser does: `navigator.onLine` changes, then the event fires. */
const go = (online: boolean): void => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(online);
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
};

describe('useOnline', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to online', () => {
    const { result } = renderHook(() => useOnline());
    expect(result.current).toBe(true);
  });

  it('responds to offline event', () => {
    const { result } = renderHook(() => useOnline());
    act(() => {
      go(false);
    });
    expect(result.current).toBe(false);
  });

  it('responds to online event', () => {
    const { result } = renderHook(() => useOnline());
    act(() => {
      go(false);
    });
    expect(result.current).toBe(false);
    act(() => {
      go(true);
    });
    expect(result.current).toBe(true);
  });

  it('starts offline when the browser already is', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { result } = renderHook(() => useOnline());
    expect(result.current).toBe(false);
  });
});
