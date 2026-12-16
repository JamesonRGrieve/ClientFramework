// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { clearLinkToken, linkToken, withoutLinkToken } from './linkToken';

const PAGE = '/user/verify-email';

const openAt = (rest: string): void => {
  window.history.replaceState({ router: 'kept' }, '', `${PAGE}${rest}`);
};

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('linkToken', () => {
  it('reads the token from the fragment', () => {
    openAt('#token=in-fragment');
    expect(linkToken()).toBe('in-fragment');
  });

  it('reads it from the query when the fragment has none', () => {
    openAt('?token=in-query#top');
    expect(linkToken()).toBe('in-query');
  });

  it('prefers the fragment when both carry one', () => {
    openAt('?token=in-query#token=in-fragment');
    expect(linkToken()).toBe('in-fragment');
  });

  it('falls back to the query when the fragment’s token is empty', () => {
    openAt('?token=in-query#token=');
    expect(linkToken()).toBe('in-query');
  });

  it('is empty when the page was opened without one', () => {
    openAt('?from=mail');
    expect(linkToken()).toBe('');
  });
});

describe('withoutLinkToken', () => {
  const at = (rest: string): string => withoutLinkToken(`https://app.example.test${PAGE}${rest}`);

  it('takes the token out of the query, keeping the other parameters and the fragment', () => {
    expect(at('?from=mail&token=t#top')).toBe(`${PAGE}?from=mail#top`);
  });

  it('takes the token out of the fragment, keeping the fragment’s other pairs', () => {
    expect(at('?from=mail#token=t&step=2')).toBe(`${PAGE}?from=mail#step=2`);
  });

  it('drops a fragment that held only the token', () => {
    expect(at('#token=t')).toBe(PAGE);
  });

  it('leaves a fragment that is not pairs alone', () => {
    expect(at('#top')).toBe(`${PAGE}#top`);
  });
});

describe('clearLinkToken', () => {
  it('takes the token out of the address bar, keeping the history entry’s state', () => {
    openAt('?from=mail#token=t');
    clearLinkToken();
    expect(`${window.location.pathname}${window.location.search}${window.location.hash}`).toBe(`${PAGE}?from=mail`);
    expect(window.history.state).toEqual({ router: 'kept' });
  });

  it('leaves an address without a token as it is', () => {
    openAt('?q=a%20b#top');
    clearLinkToken();
    expect(`${window.location.search}${window.location.hash}`).toBe('?q=a%20b#top');
  });
});
