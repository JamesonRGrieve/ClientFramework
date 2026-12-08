// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The service worker never caches the API's reads.
 *
 * Security invariant: a signed-in user's data read from the API (`/v1/user`, the data export at
 * `/v1/privacy/export`, GraphQL) is never written to Cache Storage, where it would outlive sign-out
 * and be served from there when the network fails. serwist's defaultCache does exactly that in
 * production for every same-origin GET outside `/api/` (NetworkFirst, "others"), and the API is
 * same-origin at `/v1` and `/graphql`. So the template's worker puts a NetworkOnly rule for the API
 * ahead of the defaults, and empties the caches the defaults filled when it takes over and when the
 * user signs out (the sign-out page, or a message from the page).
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
  SIGNED_IN_CACHES,
  SIGNED_OUT_MESSAGE,
  withApiNetworkOnly,
} from '../../../src/app/swRoutes';

const ORIGIN = 'https://app.example';
/** The caches the worker empties, sorted. */
const DROPPED = ['apis', 'cross-origin', 'others'];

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

/** The first rule that would handle a GET of `href` from a page on ORIGIN. */
function ruleFor(rules: readonly RuntimeCaching[], href: string): RuntimeCaching {
  const url = new URL(href);
  const sameOrigin = url.origin === ORIGIN;
  const request = new Request(url);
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
  const options: { runtimeCaching?: RuntimeCaching[] }[] = [];
  return { options };
});
vi.mock('serwist', async (actual) => ({
  ...(await actual<Record<string, object>>()),
  Serwist: class {
    constructor(options: { runtimeCaching?: RuntimeCaching[] }) {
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
  it("serwist's production defaults alone would cache the API (the hazard this guards)", () => {
    expect(ruleFor(defaults, `${ORIGIN}/v1/user`).handler).not.toBeInstanceOf(NetworkOnly);
  });

  it.each([
    `${ORIGIN}/v1/user`,
    `${ORIGIN}/v1/privacy/export`,
    `${ORIGIN}/v1/user-notifications?limit=20`,
    `${ORIGIN}/graphql`,
    'https://api.example/v1/user',
  ])('%s goes to the network only', (href) => {
    expect(ruleFor(withApiNetworkOnly(defaults), href).handler).toBeInstanceOf(NetworkOnly);
  });

  it("leaves the app's own pages and assets to the defaults", () => {
    const rules = withApiNetworkOnly(defaults);
    expect(ruleFor(rules, `${ORIGIN}/icons/icon-192.png`).handler).not.toBeInstanceOf(NetworkOnly);
    expect(ruleFor(rules, `${ORIGIN}/v1docs`).handler).not.toBeInstanceOf(NetworkOnly);
  });

  it("the template worker's Serwist takes the API rule first, then serwist's defaults", () => {
    expect(built.options).toHaveLength(1);
    expect(built.options[0]?.runtimeCaching).toEqual([apiNetworkOnly, ...defaults]);
  });
});

describe('the worker empties the caches the defaults filled', () => {
  it('names the caches the defaults write API reads to', () => {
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
