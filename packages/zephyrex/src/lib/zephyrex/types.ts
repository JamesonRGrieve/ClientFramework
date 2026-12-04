// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SignInAlternative } from '@zephyrex/auth';
import type { ComponentType, LazyExoticComponent, ReactNode } from 'react';
import type { NextRequest, NextResponse } from 'next/server.js';
import type { CspAdditions } from './contentSecurityPolicy';
import type { SecurityHeadersConfig } from './securityHeaders';
import type { PageSlots } from './PageSlots';
import type { Role } from './pages/team/teamModel';

export interface RouteDefinition {
  path: string;
  component: ComponentType<{ params: Record<string, string>; searchParams: Record<string, string> }>;
}

/** A sub-entry a nav item computes as the sidebar renders (`useChildren`). */
export interface NavChild {
  title: string;
  url: string;
}

export interface NavItemDefinition {
  title: string;
  url: string;
  icon?: ComponentType<{ className?: string }>;
  badge?: string | number;
  children?: NavItemDefinition[];
  /**
   * Sub-entries computed as the sidebar renders: a hook (it may read SWR data, so it updates live),
   * shown after any static `children`; undefined while it has nothing yet. Pass a stable function
   * (module level), as for any hook: the 3 latest campaigns under Campaigns, a wiki's record kinds
   * under Settings.
   */
  useChildren?: () => readonly NavChild[] | undefined;
  /**
   * A heading the sidebar shows over this entry and the ones after it that share it ("People",
   * "Safety"). Entries without one sit under the previous heading, or none.
   */
  group?: string;
}

export type MiddlewareHook = (req: NextRequest) => Promise<{ activated: boolean; response: NextResponse }>;

// --- Management page injection ---

/** An account-page section an extension adds; `id` is its anchor (`#manage-<id>`). */
export interface ManagementTab {
  id: string;
  label: string;
  /** Rendered as an element inside Suspense, so a `lazy()` component loads on demand. */
  component: ComponentType | LazyExoticComponent<ComponentType>;
  /** Only show for these roles. Omit = show for all authenticated users. */
  requireRole?: 'admin' | 'superadmin';
  priority?: number;
}

// --- Team page injection ---

/** What a section an extension adds below a team's members is told about the team and the viewer. */
export interface TeamSectionProps {
  teamId: string;
  teamName: string;
  /** Whether the viewer is an admin (or higher) of the team. */
  admin: boolean;
  /** Every role the viewer can see. */
  roles: Role[];
  /** The roles the viewer may grant on the team; empty unless they are an admin. */
  assignable: Role[];
}

// --- Auth page injection ---

/** A page an extension adds to the auth pages, at `<authPath><path>`, inside the auth router. */
export interface AuthPageDefinition {
  path: string;
  component: ComponentType;
  /** Only for a signed-in user; the middleware sends anyone else to sign in first. */
  requiresSession?: boolean;
}

// --- Full extension contract ---

export interface ZephyrexClientExtension {
  name: string;
  displayName?: string;
  description?: string;
  serverExtension?: string;

  // Routing
  pages?: RouteDefinition[];
  navItems?: NavItemDefinition[];
  middleware?: MiddlewareHook[];

  // Providers (React context wrappers)
  providers?: ComponentType<{ children: ReactNode }>[];

  // Settings
  settingsPanel?: ComponentType;

  // Page content injection
  pageSlots?: PageSlots;

  // Management page tabs (/user/manage)
  managementTabs?: ManagementTab[];

  // Sections below a team's members (/team)
  teamSections?: ComponentType<TeamSectionProps>[];

  // Auth pages (<authPath>/…) and the other ways to sign in the welcome page links to. These are
  // in the sign-in flow, before the server can be asked which extensions it runs, so registering
  // the extension is what turns them on.
  authPages?: AuthPageDefinition[];
  signInAlternatives?: SignInAlternative[];
  /** Sign-in modes this extension turns on: `{ magical: true }` for magic links, `{ passkey: true }` for passkeys. */
  authModes?: { magical?: boolean; passkey?: boolean };

  /**
   * Sources this extension's pages need in the app's Content-Security-Policy, merged with the app's
   * own (e.g. a payment provider's hosts, only once the app configures it).
   */
  contentSecurityPolicy?: CspAdditions;
}

export interface ZephyrexConfig {
  server: {
    /**
     * Where the browser calls the API. Sessions are HttpOnly cookies, so this should be the app's own
     * origin: '' or '/api' with the app proxying `/v1` and `/graphql` to `upstreamUrl`.
     */
    baseUrl: string;
    /**
     * Where the Next server reaches the API (the proxy target), e.g. `http://127.0.0.1:1996`. Leave it
     * unset to read `API_URI` from the environment at runtime, so one build serves every deployment.
     */
    upstreamUrl?: string;
    /**
     * The upstream when neither `upstreamUrl` nor `API_URI` is set (a dev machine). Prefer
     * `127.0.0.1` to `localhost`, which can resolve to ::1 while the API listens on IPv4 only.
     */
    fallbackUpstreamUrl?: string;
    /**
     * The security headers every page carries beside the CSP (see securityHeaders): HSTS off for an
     * edition served over plain HTTP, Permissions-Policy entries over the defaults.
     */
    securityHeaders?: SecurityHeadersConfig;
    /**
     * Whether the middleware proxies `/v1` and `/graphql` under a relative `baseUrl` to `upstreamUrl`
     * (default true). False for an app whose own route handlers answer those paths (a lite edition,
     * whose upstream is itself): the session check still uses `upstreamUrl`.
     */
    proxyApi?: boolean;
    graphqlPath?: string;
  };
  app: {
    name: string;
    /** The name as the brand writes it beside the logo ("cule"); `name` stays the name in sentences. */
    brandName?: string;
    description?: string;
    defaultTheme?: 'dark' | 'light';
    logo?: ComponentType;
    landingPage?: ComponentType;
    /**
     * Ask Gravatar for the signed-in user's picture (on by default). `false` keeps the user's email
     * hash from reaching a third party, for an app whose users shouldn't be known to be using it.
     */
    gravatar?: boolean;
    /**
     * The app's own page of plans, where an upgrade prompt sends the user. The payment extension's
     * subscribe page under the auth path when omitted.
     */
    plans?: string;
    /**
     * Pages for visitors, shown without the app's sidebar, beside the landing page, the sign-in pages
     * and `/waitlist` (which every app gets): e.g. `['/pricing', '/about']`.
     */
    visitorPaths?: readonly string[];
    /**
     * Whether markdown shows remote media (on by default): images from any https host and YouTube
     * embeds. `false` keeps both out of the Content-Security-Policy, for an app that never renders
     * user markdown with them.
     */
    remoteMedia?: boolean;
    /**
     * Where to report a vulnerability (`mailto:` or `https:`; a bare address is taken as email). The
     * middleware serves `/.well-known/security.txt` (RFC 9116) from it; none without one.
     */
    securityContact?: string;
    /** The app's vulnerability disclosure policy, for security.txt's Policy line. */
    securityPolicyUrl?: string;
    /**
     * `true` to have the middleware serve robots.txt (off by default): the site may be crawled, but
     * not the API, the account pages or `auth.privateRoutes`. Off, an app's own `app/robots.ts`
     * answers: the middleware runs before the app's routes, so a default would hide it. Behind
     * Cloudflare with its managed robots.txt on, the edge answers /robots.txt or changes it, so
     * check what the public URL returns (Atmosfar, 2026-12-04).
     */
    robotsTxt?: boolean;
    /** `true` when the app serves `/sitemap.xml`, so the framework's robots.txt names it. */
    sitemap?: boolean;
  };
  auth?: {
    /**
     * `false` for an app without accounts: no session guard in the middleware, and no sign-in
     * entry points in the shell. On by default.
     */
    enabled?: boolean;
    /** Path prefixes that need a signed-in user. */
    privateRoutes?: string[];
    /** Where the auth pages are mounted; `/user` by default. */
    authPath?: string;
    /** Where signing in lands when it interrupted no page, e.g. `/polycule`; the account page by default. */
    home?: string;
    /** What deleting an account erases, shown on the account page; a general warning when omitted. */
    deletionNote?: string;
    /**
     * Password sign-in (`basic`), on by default. Magic-link sign-in is the auth_magic_link
     * extension's: register @zephyrex/auth-magic-link to turn it on.
     */
    authModes?: { basic: boolean };
    /** Identity providers offered for sign-in (the server's oauth_consumer names, e.g. `google`). */
    oauthProviders?: string[];
    /** What each provider's sign-in button calls it, by name, e.g. `{ authentik: 'Boden Research' }`. */
    oauthLabels?: Record<string, string>;
    recaptchaSiteKey?: string;
    /** Serve only the landing page (pre-launch). */
    landingOnly?: boolean;
  };
  /**
   * Sources the app adds to the framework's Content-Security-Policy, e.g. an analytics host. The
   * framework's own third-party hosts come in only with the feature that needs them: reCAPTCHA with
   * `auth.recaptchaSiteKey`, Gravatar with `app.gravatar`, remote images and YouTube with
   * `app.remoteMedia`, and a provider's hosts from the extension that loads it.
   */
  contentSecurityPolicy?: CspAdditions;
  /**
   * Public values beyond APP_URI, COOKIE_DOMAIN and ENV that this app reads from runtime env with
   * `publicEnv`, so one build serves every instance. Served to the browser: never a secret.
   */
  runtimeEnv?: readonly string[];
  extensions?: ZephyrexClientExtension[];
  pages?: RouteDefinition[];
  navItems?: NavItemDefinition[];
  /**
   * The sidebar's order by url: the entries named here first, in this order, then the rest (the
   * app's own, then each extension's) where they were.
   */
  navOrder?: readonly string[];
  /**
   * Urls of pages the sidebar doesn't show at all. To replace an extension's entry, list the page in
   * the app's own `navItems` instead: the sidebar keeps the first entry for each url.
   */
  navHidden?: readonly string[];
  pageSlots?: PageSlots;
  overrides?: Record<string, ComponentType>;
}
