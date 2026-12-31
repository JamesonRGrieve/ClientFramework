// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { hasSession } from '@zephyrex/auth';
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';
import useSWR, { type SWRConfiguration, type SWRResponse, useSWRConfig } from 'swr';
import { z } from 'zod';
import { HTTP_STATUS } from '../api/httpStatus';
import { ApiError, StaleWriteError, type Versioned, type ZephyrexClient } from './client';
import {
  BUILT_IN_ROLES_PATH,
  type BuiltInRole,
  builtInRoleId,
  BuiltInRolesSchema,
  DEFAULT_BUILT_IN_ROLES,
} from './builtInRoles';
import { activeTeamId, setActiveTeam, teamToActivate } from './cookies';
import type { RoleFlags } from './roleGate';
import { subscribeToSession } from './sessionSignal';
import { useConfiguredClient, useHasAccounts } from './configuredClient';
import { useTypedSWR } from './useTypedSWR';
import { devWarning } from '@/lib/log';

// --- Client ---

const ClientContext = createContext<ZephyrexClient | null>(null);
export const ClientProvider = ClientContext.Provider;

/** The API client: a ClientProvider's when one is given (tests, a lite edition), else the app's own. */
export function useClient(): ZephyrexClient {
  const given = useContext(ClientContext);
  // The configured client has a context of its own, so a config handed down again re-renders no data hook.
  const configured = useConfiguredClient();
  return given ?? configured;
}

// --- Session ---

const signedOutOnServer = (): boolean => false;

/**
 * Whether this browser holds a session, safe to render with: the server can't read the cookie, so
 * it renders signed out, and hydration does too before the client re-renders with the cookie.
 * Reading `hasSession()` during render instead makes the server and the first client render
 * disagree for a signed-in user, a hydration mismatch. Every reader re-renders when the session
 * changes (`subscribeToSession`), memoised or not.
 */
export function useHasSession(): boolean {
  return useSyncExternalStore(subscribeToSession, hasSession, signedOutOnServer);
}

/**
 * Whether this page may ask the API for what a session protects: with a session, or in an app
 * without accounts (`auth.enabled: false`, a lite edition), where nobody ever signs in. A signed-out
 * visitor's page asks nothing, so it draws no 401s and sends no request a session should carry.
 */
export function useMayAsk(): boolean {
  const accounts = useHasAccounts();
  return useHasSession() || !accounts;
}

/**
 * The cache key of a protected read: its full URL (`client.url(path, params)`), so a change of
 * server (an environment switch) reads again instead of showing the old server's rows; null, so
 * nothing is asked, while the page may not ask (`useMayAsk`) or `path` is null.
 */
export function useProtectedKey(path: string | null, params?: Record<string, string>): string | null {
  const client = useClient();
  const mayAsk = useMayAsk();
  return mayAsk && path !== null ? client.url(path, params) : null;
}

export interface UseReadOptions<T> {
  /** The query string, part of the key: `client.url(path, params)`. */
  params?: Record<string, string>;
  /** False to ask nothing yet (the read waits on something else). Default true. */
  enabled?: boolean;
  /** A route a signed-out page may read (health, a public catalogue). Default false. */
  public?: boolean;
  /** SWR's own options for this read. */
  swr?: SWRConfiguration<T, Error>;
}

/**
 * One read of `path`, cached by SWR under `client.url(path, params)`: the key `useProtectedKey`,
 * `useList` and the packages' own hooks use, so a `mutate` of that key, or another hook reading it,
 * shares the entry.
 *
 * A signed-out page asks nothing (`useMayAsk`), so a public page draws no 401s, unless the route is
 * `public`; nothing is asked while `path` is null or `enabled` is false. `read` does the request,
 * given the client, the path and the params: parse the answer there.
 *
 * For a paginated list route, `useList` reads every page and keeps the rows writable.
 */
export function useRead<T>(
  path: string | null,
  read: (client: ZephyrexClient, path: string, params?: Record<string, string>) => Promise<T>,
  { params, enabled = true, public: open = false, swr }: UseReadOptions<T> = {},
  // Config named `undefined` (no read here passes suspense or fallbackData, so `data` may be undefined),
  // not swr's `any` default, so a hook that returns this keeps its answer typed.
): SWRResponse<T, Error, undefined> {
  const client = useClient();
  const mayAsk = useMayAsk();
  const key = enabled && path !== null && (open || mayAsk) ? client.url(path, params) : null;
  // SWR is handed `read` itself, bound to its arguments. An async wrapper would settle each read a
  // few microtasks after the reads beside it (useServerExtensions), and a page's answers would land
  // in two commits instead of one: the shell's render budgets count that.
  return useSWR<T, Error>(key, read.bind(undefined, client, path ?? '', params), swr);
}

const optionalText = z.string().nullable().optional();

// --- User ---

const UserSchema = z.object({
  id: z.string(),
  email: z.string(),
  first_name: optionalText,
  last_name: optionalText,
  display_name: optionalText,
  username: optionalText,
  timezone: optionalText,
  language: optionalText,
  // The row's version: the same entry as useProfile's, which writes through it.
  created_at: optionalText,
  updated_at: optionalText,
  // Whether this is the server's ROOT account: a hint for hiding root-only pages, which the server
  // still refuses to everyone else. Absent from a server older than its is_root (9e85581d).
  is_root: z.boolean().optional(),
  // When the account's current email was last proved its owner's (a verify link, a magic link or
  // single sign-on vouching for it), cleared when the email changes; email_verified says whether it
  // is set. Absent from a server older than its email_verified_at (1f0c3490).
  email_verified_at: optionalText,
  email_verified: z.boolean().optional(),
});
export type User = z.infer<typeof UserSchema>;

/**
 * The signed-in user (GET /v1/user answers `{ user }`). Without a session nothing is asked, so the
 * shell can call this on every page without drawing a 401 for a signed-out visitor. Its Config is
 * useRead's `undefined` rather than swr's `any` default, so reading the answer counts as typed.
 */
export function useUser(): SWRResponse<User, Error, undefined> {
  return useRead('/v1/user', async (client, path) => z.object({ user: UserSchema }).parse(await client.get(path)).user);
}

// --- Role ---

/**
 * The superadmin role's id on a server left at its default settings. A server may set its own
 * (`SUPERADMIN_ROLE_ID`): read it with `useBuiltInRoles`, as `useRole` does.
 */
export const SUPERADMIN_ROLE_ID = builtInRoleId(DEFAULT_BUILT_IN_ROLES, 'superadmin') ?? '';
/**
 * The admin role's id on a server left at its default settings. A server may set its own
 * (`ADMIN_ROLE_ID`): read it with `useBuiltInRoles`, as `useRole` does.
 */
export const ADMIN_ROLE_ID = builtInRoleId(DEFAULT_BUILT_IN_ROLES, 'admin') ?? '';

/**
 * This server's built-in roles (`user`, `admin`, `superadmin`) and their ids. A server older than
 * the route answers 404 and doesn't tell its ids, so the default ones are assumed, as before: one
 * set up with its own ids shows nobody as admin until it is updated. Teams' own roles are not
 * among them.
 */
export function useBuiltInRoles(): SWRResponse<readonly BuiltInRole[], Error, undefined> {
  return useRead(BUILT_IN_ROLES_PATH, async (client, path) => {
    try {
      return BuiltInRolesSchema.parse(await client.get(path)).roles;
    } catch (error) {
      if (isNotFound(error)) {
        return DEFAULT_BUILT_IN_ROLES;
      }
      throw error;
    }
  });
}

const TeamMembershipSchema = z.object({
  user_id: z.string(),
  team_id: z.string(),
  role_id: z.string(),
});
export type TeamMembership = z.infer<typeof TeamMembershipSchema>;

/**
 * Whether `error` is the server's 404: its word that the thing isn't there for this user. A team the
 * caller can't see is a 404 whether it exists or not. A read that resolves it as null has a settled
 * answer: no error is set, so nothing shows a failed load or tries again.
 *
 * A predicate for the read's own catch, not a wrapper around the request: a wrapper would settle the
 * read a step later than the reads beside it, and the page would commit twice for one load.
 */
export function isNotFound<E>(error: E): error is E & ApiError {
  return error instanceof ApiError && error.status === HTTP_STATUS.NOT_FOUND;
}

/** The viewer's role in a team, and whether they are the server's ROOT account (false until known). */
export interface Role extends RoleFlags {
  roleId: string | null;
}

/**
 * The signed-in user's role in `teamId` (default: the active team). Roles belong to team
 * memberships, not users, so this reads the team's members (GET /v1/team/{id}/user). Whether it is
 * the admin or superadmin role is read against this server's built-in roles, never fixed ids.
 */
export function useRole(teamId: string | null = activeTeamId()): Role {
  const { data: user } = useUser();
  // A team the user can't see answers 404: no membership, so no role (and the same null useTeamMembers reads).
  const { data: members } = useRead(teamId === null ? null : `/v1/team/${teamId}/user`, async (client, path) => {
    try {
      return z.object({ user_teams: z.array(TeamMembershipSchema) }).parse(await client.get(path)).user_teams;
    } catch (error) {
      if (isNotFound(error)) {
        return null;
      }
      throw error;
    }
  });
  const roleId = members?.find((member) => member.user_id === user?.id)?.role_id ?? null;
  // This server's own ids for the roles: neither flag holds until they have loaded.
  const { data: builtIns } = useBuiltInRoles();
  const adminId = builtInRoleId(builtIns, 'admin');
  const superAdminId = builtInRoleId(builtIns, 'superadmin');
  // ROOT is the account, not a team role: false while the user loads, and for any other account.
  const isRoot = user?.is_root === true;
  return useMemo(() => {
    const isSuperAdmin = roleId !== null && roleId === superAdminId;
    return { isAdmin: isSuperAdmin || (roleId !== null && roleId === adminId), isSuperAdmin, isRoot, roleId };
  }, [roleId, adminId, superAdminId, isRoot]);
}

// --- Teams ---

export const TeamSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: optionalText,
  // The row's version, sent back verbatim as If-Match on every change.
  created_at: optionalText,
  updated_at: optionalText,
});
export type Team = z.infer<typeof TeamSchema>;

/** The server's own team, which every user is in and none works in. */
export const SYSTEM_TEAM_ID = 'FFFFFFFF-FFFF-FFFF-0000-FFFFFFFFFFFF';

/**
 * The signed-in user's teams, without the system team; nothing is asked without a session. The
 * active team is kept on one of them: a removed or missing one is replaced by the first.
 */
export function useTeams(): SWRResponse<Team[], Error, undefined> {
  return useRead('/v1/team', async (client, path) => {
    const teams = z
      .object({ teams: z.array(TeamSchema) })
      .parse(await client.get(path))
      .teams.filter((team) => team.id !== SYSTEM_TEAM_ID);
    const active = teamToActivate(
      teams.map((team) => team.id),
      activeTeamId() ?? undefined,
    );
    if (active !== null) {
      setActiveTeam(active);
    }
    return teams;
  });
}

/**
 * One of the user's teams: `teamId`, or the active team when it is omitted. Undefined while the
 * teams load; null when the user isn't in it (or has no active team).
 */
export function useSelectedTeam(teamId?: string): Team | null | undefined {
  const { data: teams } = useTeams();
  if (teams === undefined) {
    return undefined;
  }
  const id = teamId === undefined || teamId === '' ? activeTeamId() : teamId;
  return teams.find((team) => team.id === id) ?? null;
}

/**
 * One team by id: undefined while it loads, and null when the server answers 404, which it does for a
 * team the caller can't see, whether it doesn't exist or they aren't a member ("Team not found").
 * Any other failure is the error.
 */
export function useTeam(id?: string): SWRResponse<Team | null, Error, undefined> {
  return useRead(id !== undefined && id !== '' ? `/v1/team/${id}` : null, async (client, path) => {
    try {
      return z.object({ team: TeamSchema }).parse(await client.get(path)).team;
    } catch (error) {
      if (isNotFound(error)) {
        return null;
      }
      throw error;
    }
  });
}

// --- Extensions (server-side) ---

const ServerExtensionSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: optionalText,
});
export type ServerExtension = z.infer<typeof ServerExtensionSchema>;

/** Answers that mean "no server extensions here": signed out (401), or an API without the route (404). */
const NO_EXTENSIONS_STATUSES: ReadonlySet<number> = new Set([HTTP_STATUS.UNAUTHORIZED, HTTP_STATUS.NOT_FOUND]);

/**
 * The extensions the server runs (GET /v1/extension). In an app with accounts it needs a session,
 * so a signed-out visitor sends nothing (and no 401 lands on a public page). An app without
 * accounts (`auth.enabled: false`, a lite edition) asks regardless, since nobody ever signs in;
 * its `{ "extensions": [] }` reads as none. On the first read a 401 or 404 reads as none (a server
 * without the route). Once the list has loaded, it stays: a later 404 is no reason to drop every
 * server extension's pages (it is logged in development), and a later 401 is a lost session, which
 * the signed-out path handles. Either fails that read, and the list it had is kept.
 */
export function useServerExtensions(): SWRResponse<ServerExtension[], Error, undefined> {
  const client = useClient();
  const key = useProtectedKey('/v1/extension');
  const { cache } = useSWRConfig();
  return useTypedSWR<ServerExtension[]>(key, async () => {
    try {
      return z.object({ extensions: z.array(ServerExtensionSchema) }).parse(await client.get('/v1/extension')).extensions;
    } catch (error) {
      if (error instanceof ApiError && NO_EXTENSIONS_STATUSES.has(error.status)) {
        const loaded = key !== null && cache.get(key)?.data !== undefined;
        if (!loaded) {
          return [];
        }
        if (error.status === HTTP_STATUS.NOT_FOUND) {
          devWarning('GET /v1/extension answered 404 after it had loaded: the extensions it listed are kept.');
        }
      }
      throw error;
    }
  });
}

// --- Providers ---

const ProviderSchema = z.object({
  id: z.string(),
  name: z.string(),
  friendly_name: optionalText,
});
export type Provider = z.infer<typeof ProviderSchema>;

export function useProviders(): SWRResponse<Provider[], Error, undefined> {
  return useRead(
    '/v1/provider',
    async (client, path) => z.object({ providers: z.array(ProviderSchema) }).parse(await client.get(path)).providers,
  );
}

// --- Notifications ---

const NotificationSchema = z.object({
  id: z.string(),
  title: z.string(),
  content: z.string(),
  reference_type: optionalText,
  reference_id: optionalText,
  created_at: z.string(),
});

const UserNotificationSchema = z.object({
  id: z.string(),
  notification_id: z.string(),
  read: z.boolean(),
  acknowledged: z.boolean(),
  created_at: optionalText,
  updated_at: optionalText,
});

/** One notification delivered to the signed-in user, with their read state. `id` is the delivery's id. */
export interface Notification {
  id: string;
  notificationId: string;
  title: string;
  content: string;
  referenceType: string | null;
  referenceId: string | null;
  createdAt: string;
  read: boolean;
  acknowledged: boolean;
  /** The delivery's version, which guards marking it read. */
  delivery: Versioned;
}

/** Join the user's deliveries (read state) to the notifications they deliver, newest first. */
export function toInbox(
  deliveries: readonly z.infer<typeof UserNotificationSchema>[],
  notifications: readonly z.infer<typeof NotificationSchema>[],
): Notification[] {
  const byId = new Map(notifications.map((notification) => [notification.id, notification]));
  return deliveries
    .flatMap((delivery) => {
      const notification = byId.get(delivery.notification_id);
      return notification === undefined
        ? []
        : [
            {
              id: delivery.id,
              notificationId: notification.id,
              title: notification.title,
              content: notification.content,
              referenceType: notification.reference_type ?? null,
              referenceId: notification.reference_id ?? null,
              createdAt: notification.created_at,
              read: delivery.read,
              acknowledged: delivery.acknowledged,
              delivery: { created_at: delivery.created_at, updated_at: delivery.updated_at },
            },
          ];
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * The signed-in user's notification inbox (GET /v1/user-notifications joined to /v1/notifications).
 * Without a session nothing is asked, so a signed-out page draws no 401s.
 */
export function useNotifications(): SWRResponse<Notification[], Error, undefined> {
  return useRead('/v1/user-notifications', async (client, path) => {
    const [deliveries, notifications] = await Promise.all([client.get(path), client.get('/v1/notifications')]);
    return toInbox(
      z.object({ user_notifications: z.array(UserNotificationSchema) }).parse(deliveries).user_notifications,
      z.object({ notifications: z.array(NotificationSchema) }).parse(notifications).notifications,
    );
  });
}

/**
 * Mark one delivered notification read (PATCH /v1/user-notifications/{id}/read), guarded by the
 * delivery as loaded. Marking read only ever sets the read flag, so when the delivery changed first
 * it is marked against its current version, unless it is already read there.
 */
export function useMarkNotificationRead(): (notification: Notification) => Promise<void> {
  const client = useClient();
  const { mutate } = useNotifications();
  return useCallback(
    async (notification: Notification): Promise<void> => {
      const path = `/v1/user-notifications/${encodeURIComponent(notification.id)}/read`;
      try {
        await client.patch(path, {}, notification.delivery);
      } catch (failure) {
        if (!(failure instanceof StaleWriteError) || failure.current === null) {
          throw failure;
        }
        const current = UserNotificationSchema.parse(failure.current);
        if (!current.read) {
          await client.patch(path, {}, current);
        }
      }
      await mutate();
    },
    [client, mutate],
  );
}
