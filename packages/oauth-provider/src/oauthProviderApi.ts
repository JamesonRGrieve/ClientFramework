// SPDX-License-Identifier: AGPL-3.0-or-later
// The server's oauth_provider, as the signed-in user meets it: an app's request to use their account
// (shown on the consent page, then approved or denied), and the apps they already let in (grants).
import useSWR, { type SWRResponse } from 'swr';
import { ApiError, useClient, useProtectedKey, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

export const AUTHORIZE_REQUESTS_ENDPOINT = '/v1/oauth2/authorize/requests';
export const GRANTS_ENDPOINT = '/v1/oauth2/grants';

const HTTP_NOT_FOUND = 404;

/** A pending authorization request, as the consent page shows it (the server's PendingAuthorization). */
export const PendingAuthorizationSchema = z.object({
  request_id: z.string(),
  client_id: z.string(),
  client_name: z.string(),
  redirect_uri: z.string(),
  scopes: z.array(z.string()),
  /** What the user already consented to for this client. */
  granted_scopes: z.array(z.string()),
  prompt: z.array(z.string()),
  max_age: z.number().int().nullable(),
  expires_at: z.string(),
});
export type PendingAuthorization = z.infer<typeof PendingAuthorizationSchema>;

/** Where to send the browser once the user decided (the server's AuthorizationRedirect). */
export const AuthorizationRedirectSchema = z.object({ redirect_to: z.string() });
export type AuthorizationRedirect = z.infer<typeof AuthorizationRedirectSchema>;

/** An app the user let in, and to what (the server's OauthGrantModel). */
export const GrantSchema = z.object({
  id: z.string(),
  client_id: z.string(),
  client_name: z.string(),
  /** Space-delimited, as the server stores them. */
  scopes: z.string(),
  created_at: z.string(),
  // The row's version, sent back verbatim as If-Match on a revoke.
  updated_at: z.string().nullable().optional(),
});
export type Grant = z.infer<typeof GrantSchema>;

/** The OpenID Connect scope that names the account: an app asking for it cannot work without it. */
export const OPENID_SCOPE = 'openid';

const SCOPE_WORDS: Readonly<Record<string, string>> = {
  [OPENID_SCOPE]: 'Know which account is yours',
  profile: 'See your name and profile',
  email: 'See your email address',
  offline_access: 'Keep access while you are away',
};

/** What a scope lets the app do, in plain words; an unknown scope is shown by its name. */
export function describeScope(scope: string): string {
  return SCOPE_WORDS[scope] ?? `Use “${scope}”`;
}

/** A grant's scopes as a list. */
export function grantScopes(grant: Grant): string[] {
  return grant.scopes.split(' ').filter((scope) => scope.length > 0);
}

/**
 * Whether approving needs a sign-in fresher than the session has: the app asked for one (prompt
 * login) or for a recent one (max_age). The server refuses those with a plain 401 for now, which
 * the client takes as signing out, so the page asks for the fresh sign-in before it posts.
 */
export function needsFreshSignIn(pending: PendingAuthorization): boolean {
  return pending.prompt.includes('login') || pending.max_age !== null;
}

/** The redirect URI's host, shown beside the app's own name; the address itself when it won't parse. */
export function redirectHost(redirectUri: string): string {
  try {
    return new URL(redirectUri).host || redirectUri;
  } catch {
    return redirectUri;
  }
}

const requestPath = (requestId: string): string => `${AUTHORIZE_REQUESTS_ENDPOINT}/${encodeURIComponent(requestId)}`;

/** A pending request by id: null once it is unknown, expired, already answered, or its app is gone. */
export function usePendingAuthorization(
  requestId: string | null,
): SWRResponse<PendingAuthorization | null, Error, undefined> {
  const client = useClient();
  const key = useProtectedKey(requestId === null ? null : requestPath(requestId));
  return useSWR<PendingAuthorization | null, Error>(
    key,
    async () => {
      try {
        return PendingAuthorizationSchema.parse(await client.get(requestPath(requestId ?? '')));
      } catch (error) {
        if (error instanceof ApiError && error.status === HTTP_NOT_FOUND) {
          return null;
        }
        throw error;
      }
    },
    // A decision closes the request: a read again afterwards would only say so.
    { revalidateOnFocus: false, revalidateOnReconnect: false },
  );
}

/**
 * Records the user's decision and answers where to send the browser: the app's registered redirect
 * URI, with a code or with access_denied. Approving sends the scopes the user kept.
 */
export async function decide(
  client: ZephyrexClient,
  requestId: string,
  decision: { approve: true; scopes: string[] } | { approve: false },
): Promise<string> {
  const answer = await client.post(`${requestPath(requestId)}/decision`, decision);
  return AuthorizationRedirectSchema.parse(answer).redirect_to;
}

/** Whether an error says the request is no longer open (404). */
export function isClosedRequest<E>(error: E): boolean {
  return error instanceof ApiError && error.status === HTTP_NOT_FOUND;
}
