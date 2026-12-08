// SPDX-License-Identifier: AGPL-3.0-or-later
import { CSRF_COOKIE } from '@zephyrex/auth';
import { act, render } from '@testing-library/react';
import { deleteCookie, setCookie } from 'cookies-next/client';
import { memo, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useHasSession } from './hooks';
import { notifySessionChanged, SESSION_CHANGED_EVENT, subscribeToSession } from './sessionSignal';
import { TestWrapper } from '@/testing/TestWrapper';

const COOKIE_PATH = { path: '/' };
const SIGNED_IN = 'signed in';
const SIGNED_OUT = 'signed out';

/** A Cookie Store for this test's window, where the browser would report cookie changes. */
const withCookieStore = (): EventTarget => {
  const store = new EventTarget();
  Object.defineProperty(window, 'cookieStore', { value: store, configurable: true });
  return store;
};

describe('subscribeToSession', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'cookieStore');
  });

  it('calls back on a sign-in or sign-out notice, a cookie change, and the tab coming back', () => {
    const store = withCookieStore();
    const onChange = vi.fn();
    const stop = subscribeToSession(onChange);
    notifySessionChanged();
    window.dispatchEvent(new Event(SESSION_CHANGED_EVENT));
    store.dispatchEvent(new Event('change'));
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onChange).toHaveBeenCalledTimes(5);
    stop();
    notifySessionChanged();
    store.dispatchEvent(new Event('change'));
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(onChange).toHaveBeenCalledTimes(5);
  });

  it('listens without a Cookie Store, where the browser has none', () => {
    const onChange = vi.fn();
    const stop = subscribeToSession(onChange);
    window.dispatchEvent(new Event('focus'));
    expect(onChange).toHaveBeenCalledOnce();
    stop();
  });
});

describe('useHasSession', () => {
  afterEach(() => {
    setCookie(CSRF_COOKIE, 'csrf-test', COOKIE_PATH);
  });

  it('re-renders a memoised reader on a session notice, with no render from outside', () => {
    let renders = 0;
    const Status = memo(function SessionStatus(): ReactElement {
      renders += 1;
      return <p data-testid='session'>{useHasSession() ? SIGNED_IN : SIGNED_OUT}</p>;
    });
    const view = render(
      <TestWrapper>
        <Status />
      </TestWrapper>,
    );
    expect(view.getByTestId('session')).toHaveTextContent(SIGNED_IN);
    const before = renders;
    act(() => {
      deleteCookie(CSRF_COOKIE, COOKIE_PATH);
      notifySessionChanged();
    });
    expect(view.getByTestId('session')).toHaveTextContent(SIGNED_OUT);
    act(() => {
      setCookie(CSRF_COOKIE, 'csrf-next', COOKIE_PATH);
      window.dispatchEvent(new Event('focus'));
    });
    expect(view.getByTestId('session')).toHaveTextContent(SIGNED_IN);
    expect(renders - before).toBe(2);
  });

  it('does not re-render on a notice that changes nothing', () => {
    let renders = 0;
    const Status = memo(function SessionStatus(): ReactElement {
      renders += 1;
      return <p>{useHasSession() ? SIGNED_IN : SIGNED_OUT}</p>;
    });
    render(
      <TestWrapper>
        <Status />
      </TestWrapper>,
    );
    const before = renders;
    act(() => {
      notifySessionChanged();
      window.dispatchEvent(new Event('focus'));
    });
    expect(renders).toBe(before);
  });
});
