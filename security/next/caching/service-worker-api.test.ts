// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The service worker never caches the API's reads or the app's pages.
 *
 * Security invariant: a signed-in user's data, read from the API (`/v1/user`, the data export at
 * `/v1/privacy/export`, GraphQL) or rendered into a page by the server (a navigation, the App
 * Router's RSC fetch), is never written to Cache Storage, where it would outlive sign-out and be
 * served from there when the network fails, on a shared device to whoever comes next. serwist's
 * defaultCache does exactly that in production: NetworkFirst for every same-origin GET outside
 * `/api/` ("others"), and for pages ("pages", "pages-rsc", "pages-rsc-prefetch"); the API is
 * same-origin at `/v1` and `/graphql`. So the template's worker puts NetworkOnly rules for the API
 * and for pages ahead of the defaults, answers a navigation the network fails with a precached
 * offline page, and empties the caches the defaults filled when it takes over and when the user
 * signs out (the sign-out page, or a message from the page).
 *
 * The rules are walked as serwist routes them: in order, the first whose method and matcher fit
 * the request handles it. The worker itself is loaded with a stand-in scope, so its listeners are
 * the ones a browser would run.
 */
import { NetworkOnly, type RuntimeCaching } from 'serwist';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JsonValue } from 'zephyrex';
import {
  apiNetworkOnly,
  isSignedOutMessage,
  isSignOut,
  OFFLINE_PAGE,
  offlineFallback,
  pageNetworkOnly,
  SIGNED_IN_CACHES,
  SIGNED_OUT_MESSAGE,
  withNetworkOnly,
} from '../../../src/app/swRoutes';
import { sourceText } from '../../sourceFiles';

const ORIGIN = 'https://app.example';
const TEAM = `${ORIGIN}/team`;
/** The caches the worker empties, sorted. */
const DROPPED = ['apis', 'cross-origin', 'others', 'pages', 'pages-rsc', 'pages-rsc-prefetch'];

/** Node has no ExtendableEvent: an Event whose waitUntil collects what it is given. */
class WorkerEvent extends Event {
  readonly pending: Promise<unknown>[] = [];
  constructor(
    type: string,
    readonly request?: Request,
    readonly data?: JsonValue,
  ) {
    super(type);
  }
  waitUntil(work: Promise<unknown>): void {
    this.pending.push(work);
  }
}

/** How a browser would send the GET: a navigation, the router's RSC fetch, or a plain fetch. */
type Kind = 'navigate' | 'rsc' | 'prefetch' | 'fetch';

/**
 * A GET of `href` as a browser sends it. Node's Request refuses `mode: 'navigate'` and sets no
 * destination, so a navigation's mode and destination are set on the request itself.
 */
function requestFor(href: string, kind: Kind = 'fetch'): Request {
  const headers: Record<string, string> = {};
  if (kind === 'rsc' || kind === 'prefetch') {
    headers.RSC = '1';
  }
  if (kind === 'prefetch') {
    headers['Next-Router-Prefetch'] = '1';
  }
  const request = new Request(href, { headers });
  if (kind === 'navigate') {
    Object.defineProperty(request, 'mode', { value: 'navigate' });
    Object.defineProperty(request, 'destination', { value: 'document' });
  }
  return request;
}

/** The first rule that would handle a GET of `href` from a page on ORIGIN. */
function ruleFor(rules: readonly RuntimeCaching[], href: string, kind: Kind = 'fetch'): RuntimeCaching {
  const url = new URL(href);
  const sameOrigin = url.origin === ORIGIN;
  const request = requestFor(href, kind);
  const event = new WorkerEvent('fetch', request);
  const found = rules.find((rule) => {
    if ((rule.method ?? 'GET') !== 'GET') {
      return false;
    }
    const { matcher } = rule;
    if (matcher instanceof RegExp) {
      // serwist's RegExpRoute: a cross-origin URL matches only from its first character.
      const match = matcher.exec(url.href);
      return match !== null && (sameOrigin || match.index === 0);
    }
    if (typeof matcher === 'function') {
      return Boolean(matcher({ url, request, sameOrigin, event }));
    }
    return false;
  });
  if (found === undefined) {
    throw new Error(`No rule handles ${href}`);
  }
  return found;
}

// defaultCache is chosen when its module loads, so production's rules (not development's one
// NetworkOnly) need NODE_ENV set before anything is imported; one module graph, so the worker and
// this test share swRoutes and serwist.
vi.hoisted(() => {
  vi.stubEnv('NODE_ENV', 'production');
});

// The worker's Serwist, recorded instead of run: its options are what the test checks.
const built = vi.hoisted(() => {
  const options: { runtimeCaching?: RuntimeCaching[]; fallbacks?: object }[] = [];
  return { options };
});
vi.mock('serwist', async (actual) => ({
  ...(await actual<Record<string, object>>()),
  Serwist: class {
    constructor(options: { runtimeCaching?: RuntimeCaching[]; fallbacks?: object }) {
      built.options.push(options);
    }
    addEventListeners(): void {
      // serwist's own listeners are not under test.
    }
  },
}));

let defaults: RuntimeCaching[] = [];
const listeners = new Map<string, (event: WorkerEvent) => void>();
const deleted: string[] = [];

/** Runs the worker's `type` listener with `event`, and waits for what it kept the worker alive for. */
async function dispatch(type: string, event: WorkerEvent): Promise<void> {
  const listener = listeners.get(type);
  if (listener === undefined) {
    throw new Error(`The worker has no ${type} listener`);
  }
  listener(event);
  await Promise.all(event.pending);
}

beforeAll(async () => {
  ({ defaultCache: defaults } = await import('@serwist/next/worker'));
  vi.stubGlobal('self', {
    __SW_MANIFEST: [],
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: (event: WorkerEvent) => void) => {
      listeners.set(type, listener);
    },
  });
  vi.stubGlobal('caches', {
    delete: async (name: string): Promise<boolean> => {
      // Cache Storage answers on a later turn.
      await Promise.resolve();
      deleted.push(name);
      return true;
    },
  });
  await import('../../../src/app/sw');
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  deleted.length = 0;
});

describe('service worker runtime caching', () => {
  it.each<[string, Kind]>([
    [`${ORIGIN}/v1/user`, 'fetch'],
    [TEAM, 'navigate'],
    [TEAM, 'rsc'],
  ])("serwist's production defaults alone would cache %s (%s), the hazard this guards", (href, kind) => {
    expect(ruleFor(defaults, href, kind).handler).not.toBeInstanceOf(NetworkOnly);
  });

  it.each([
    `${ORIGIN}/v1/user`,
    `${ORIGIN}/v1/privacy/export`,
    `${ORIGIN}/v1/user-notifications?limit=20`,
    `${ORIGIN}/graphql`,
    'https://api.example/v1/user',
  ])('the API read %s goes to the network only', (href) => {
    expect(ruleFor(withNetworkOnly(defaults), href)).toBe(apiNetworkOnly);
  });

  it.each<[string, Kind]>([
    [TEAM, 'navigate'],
    [ORIGIN, 'navigate'],
    [TEAM, 'rsc'],
    [TEAM, 'prefetch'],
    [`${TEAM}?_rsc=1x2y`, 'fetch'],
  ])('the page %s (%s) goes to the network only', (href, kind) => {
    expect(ruleFor(withNetworkOnly(defaults), href, kind)).toBe(pageNetworkOnly);
  });

  it.each([
    [`${ORIGIN}/_next/static/chunks/app-1a2b.js`, 'next-static-js-assets'],
    [`${ORIGIN}/icons/icon-192.png`, 'static-image-assets'],
    [`${ORIGIN}/fonts/inter.woff2`, 'static-font-assets'],
    [`${ORIGIN}/_next/data/build1/docs.json`, 'next-data'],
  ])("leaves the static asset %s to serwist's %s cache", (href, cacheName) => {
    expect(ruleFor(withNetworkOnly(defaults), href).handler).toHaveProperty('cacheName', cacheName);
  });

  it("the template worker's Serwist takes the API and page rules first, then serwist's defaults", () => {
    expect(built.options).toHaveLength(1);
    expect(built.options[0]?.runtimeCaching).toEqual([apiNetworkOnly, pageNetworkOnly, ...defaults]);
  });
});

describe('a navigation the network fails gets the offline page', () => {
  it('the worker falls back to the offline page', () => {
    expect(built.options[0]?.fallbacks).toEqual({ entries: [offlineFallback] });
    expect(offlineFallback.url).toBe(OFFLINE_PAGE);
  });

  it.each<[Kind, boolean]>([
    ['navigate', true],
    ['rsc', false],
    ['fetch', false],
  ])('for a %s request: %s', (kind, expected) => {
    const request = requestFor(TEAM, kind);
    const event = new WorkerEvent('fetch', request);
    expect(offlineFallback.matcher({ request, event, error: new Error('offline') })).toBe(expected);
  });

  it('the build precaches the offline page, with a revision per build (next.config.js)', () => {
    const config = sourceText('next.config.js');
    expect(config).toContain(`const OFFLINE_PAGE = '${OFFLINE_PAGE}';`);
    expect(config).toContain('additionalPrecacheEntries: [{ url: OFFLINE_PAGE, revision: randomUUID() }]');
  });

  it('the offline page is a static page of the app', () => {
    expect(sourceText(`src/app${OFFLINE_PAGE}/page.tsx`)).toContain("export const dynamic = 'force-static';");
  });
});

describe('the worker empties the caches the defaults filled', () => {
  it('names the caches the defaults write API reads and pages to', () => {
    expect([...SIGNED_IN_CACHES].sort()).toEqual(DROPPED);
  });

  it('when it takes over', async () => {
    await dispatch('activate', new WorkerEvent('activate'));
    expect(deleted.sort()).toEqual(DROPPED);
  });

  it.each([`${ORIGIN}/user/logout`, `${ORIGIN}/auth/logout?_rsc=1x`])('when the page fetches %s', async (href) => {
    await dispatch('fetch', new WorkerEvent('fetch', new Request(href)));
    expect(deleted.sort()).toEqual(DROPPED);
  });

  it.each([`${ORIGIN}/user/login`, `${ORIGIN}/v1/user`, 'https://elsewhere.example/user/logout'])(
    'not when the page fetches %s',
    async (href) => {
      await dispatch('fetch', new WorkerEvent('fetch', new Request(href)));
      expect(deleted).toEqual([]);
    },
  );

  it('when the page posts that the user signed out', async () => {
    await dispatch('message', new WorkerEvent('message', undefined, { ...SIGNED_OUT_MESSAGE }));
    expect(deleted.sort()).toEqual(DROPPED);
  });

  it.each([[{ type: 'SKIP_WAITING' }], ['zephyrex:signed-out'], [null]])('not for the message %j', async (data) => {
    await dispatch('message', new WorkerEvent('message', undefined, data));
    expect(deleted).toEqual([]);
  });

  it('reads the sign-out page and message the same way the listeners do', () => {
    expect(isSignOut(new URL(`${ORIGIN}/user/logout`), ORIGIN)).toBe(true);
    expect(isSignedOutMessage({ type: 'zephyrex:signed-out' })).toBe(true);
  });
});
