// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type * as CookiesNext from 'cookies-next/client';
import { setCookie } from 'cookies-next/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCookiePreference } from './useCookiePreference';

// The real cookie writer, watched: the tests count how often the choice is written.
vi.mock('cookies-next/client', async (importOriginal) => {
  const actual = await importOriginal<typeof CookiesNext>();
  return { ...actual, setCookie: vi.fn(actual.setCookie) };
});

const COOKIE = 'tone';
const DEFAULTS = ['calm', 'bright', 'muted'];

const clearCookie = (): void => {
  document.cookie = `${COOKIE}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT`;
};

describe('useCookiePreference', () => {
  beforeEach(() => {
    clearCookie();
    document.body.className = '';
    document.documentElement.className = '';
    vi.mocked(setCookie).mockClear();
  });

  afterEach(clearCookie);

  it('starts from the initial value, shows it as a class on the body and remembers it', () => {
    const { result } = renderHook(() =>
      useCookiePreference({ cookieName: COOKIE, defaults: DEFAULTS, initialValue: 'bright' }),
    );
    expect(result.current.current).toBe('bright');
    expect(result.current.options).toEqual(DEFAULTS);
    expect(document.body).toHaveClass('bright');
    expect(document.cookie).toContain(`${COOKIE}=bright`);
  });

  it('takes the first option when there is no initial value', () => {
    const { result } = renderHook(() => useCookiePreference({ cookieName: COOKIE, defaults: DEFAULTS }));
    expect(result.current.current).toBe('calm');
  });

  it('keeps the choice stored in the cookie over the initial value', () => {
    document.cookie = `${COOKIE}=muted; path=/`;
    const { result } = renderHook(() =>
      useCookiePreference({ cookieName: COOKIE, defaults: DEFAULTS, initialValue: 'bright' }),
    );
    expect(result.current.current).toBe('muted');
    expect(document.body).toHaveClass('muted');
  });

  it('ignores a stored value that is not one of the options, rather than making it a class', () => {
    // A cookie is the browser's to change: one with a space would throw in classList.add.
    document.cookie = `${COOKIE}=${encodeURIComponent('not an option')}; path=/`;
    const { result } = renderHook(() =>
      useCookiePreference({ cookieName: COOKIE, defaults: DEFAULTS, initialValue: 'bright' }),
    );
    expect(result.current.current).toBe('bright');
    expect(document.body.className).toBe('bright');
    expect(document.cookie).toContain(`${COOKIE}=bright`);
  });

  it('switches the class and the cookie to a new choice, removing the old class', () => {
    const { result } = renderHook(() =>
      useCookiePreference({ cookieName: COOKIE, defaults: DEFAULTS, initialValue: 'calm' }),
    );
    act(() => {
      result.current.setCurrent('muted');
    });
    expect(result.current.current).toBe('muted');
    expect(document.body).toHaveClass('muted');
    expect(document.body).not.toHaveClass('calm');
    expect(document.cookie).toContain(`${COOKIE}=muted`);
  });

  it('changes nothing when set to a value that is not one of the options', () => {
    const { result } = renderHook(() =>
      useCookiePreference({ cookieName: COOKIE, defaults: DEFAULTS, initialValue: 'calm' }),
    );
    act(() => {
      result.current.setCurrent('loud');
    });
    expect(result.current.current).toBe('calm');
    expect(document.body.className).toBe('calm');
  });

  it('normalizes stored and set values, and leaves out the class shouldAddClass refuses', () => {
    document.cookie = `${COOKIE}=default; path=/`;
    const normalize = (value: string): string => (value === 'default' ? 'calm' : value);
    const shouldAddClass = (value: string): boolean => value !== 'calm';
    const { result } = renderHook(() =>
      useCookiePreference({ cookieName: COOKIE, defaults: DEFAULTS, target: 'html', normalize, shouldAddClass }),
    );
    expect(result.current.current).toBe('calm');
    expect(document.documentElement.className).toBe('');
    act(() => {
      result.current.setCurrent('bright');
    });
    expect(document.documentElement).toHaveClass('bright');
    expect(document.body.className).toBe('');
  });

  it('writes the cookie once per choice, not on every render', () => {
    // Without normalize and shouldAddClass of its own, the caller (useAppearance) used to get new
    // default functions each render, and the effect wrote the cookie again every time.
    const { rerender } = renderHook(() => useCookiePreference({ cookieName: COOKIE, defaults: DEFAULTS }));
    const writes = vi.mocked(setCookie).mock.calls.length;
    rerender();
    rerender();
    expect(vi.mocked(setCookie).mock.calls.length).toBe(writes);
  });
});
