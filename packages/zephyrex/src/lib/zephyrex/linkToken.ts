// SPDX-License-Identifier: AGPL-3.0-or-later

/** The name a one-time link (a verify link, a pairing code) carries its token under. */
const TOKEN = 'token';

/** A fragment's `key=value` pairs, without its `#`. */
const fragmentOf = (hash: string): URLSearchParams => new URLSearchParams(hash.slice(1));

/**
 * The one-time token the page was opened with, '' when there is none. It is read from the fragment
 * (`#token=…`) first, which the browser never sends to a server, so it stays out of every access log
 * and proxy on the way. Then it is read from the query (`?token=…`), which links sent before the
 * server moved it still carry.
 */
export function linkToken(): string {
  const inFragment = fragmentOf(window.location.hash).get(TOKEN);
  if (inFragment !== null && inFragment !== '') {
    return inFragment;
  }
  return new URLSearchParams(window.location.search).get(TOKEN) ?? '';
}

/** `href` as a same-origin path without its token, in the query or the fragment; all else is kept. */
export function withoutLinkToken(href: string): string {
  const url = new URL(href);
  url.searchParams.delete(TOKEN);
  const fragment = fragmentOf(url.hash);
  // A fragment that isn't the token's (`#top`) is left as it is: read as pairs, it would come back `#top=`.
  if (fragment.has(TOKEN)) {
    fragment.delete(TOKEN);
    url.hash = fragment.toString();
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Takes the link's token out of the address bar (and so out of history, screenshots and onlookers' view),
 * keeping the history entry and the router's state. It does nothing when the address carries none.
 */
export function clearLinkToken(): void {
  const { hash, href, search } = window.location;
  if (new URLSearchParams(search).has(TOKEN) || fragmentOf(hash).has(TOKEN)) {
    window.history.replaceState(window.history.state, '', withoutLinkToken(href));
  }
}
