// SPDX-License-Identifier: AGPL-3.0-or-later
// The server's /v1/cloud routes: the signed-in user's own files at a service they signed in to, reached
// with their own token from oauth_consumer. Only delegated services are served (Google Drive); the
// deployment's object stores are never reachable here. Read only: a list (in a folder, or searched) and
// one file as text.
import type { SWRResponse } from 'swr';
import { ApiError, RateLimitError, useClient, useProtectedKey, useTypedSWR, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

export const CLOUD_ENDPOINT = '/v1/cloud';
/** The one delegated service the server serves (PRV_GoogleDrive), and its name in plain words. */
export const GOOGLE_DRIVE = 'google_drive';
export const GOOGLE_DRIVE_NAME = 'Google Drive';
/** The server's cap on a search (BLL_Cloud.MAX_SEARCH_LENGTH); longer is refused with 422. */
export const MAX_SEARCH_LENGTH = 200;

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const HTTP_BAD_GATEWAY = 502;
const MS_PER_SECOND = 1000;

/** A file (or folder) at the service, as the server lists it. `path` is its id there. */
export const CloudFileSchema = z.object({
  path: z.string(),
  name: z.string(),
  mime_type: z.string().nullable().optional(),
  modified_at: z.string().nullable().optional(),
  size: z.number().nullable().optional(),
  starred: z.boolean().default(false),
  is_folder: z.boolean().default(false),
});
export type CloudFile = z.infer<typeof CloudFileSchema>;

/** A file read as text: a Google Doc exported as Markdown, or a text or Markdown file as itself. */
export const CloudFileContentSchema = CloudFileSchema.extend({ content: z.string() });
export type CloudFileContent = z.infer<typeof CloudFileContentSchema>;

const CloudFileListSchema = z.object({ files: z.array(CloudFileSchema) });
const CloudFileReadSchema = z.object({ file: CloudFileContentSchema });

const servicePath = (provider: string): string => `${CLOUD_ENDPOINT}/${encodeURIComponent(provider)}`;

/** The list's address: `folder`'s entries ('' is the top), or those matching `search` when it has any text. */
export function filesPath(provider: string, folder: string, search: string): string {
  const query = new URLSearchParams();
  if (folder !== '') {
    query.set('folder', folder);
  }
  const words = search.trim();
  if (words !== '') {
    query.set('search', words);
  }
  const text = query.toString();
  return `${servicePath(provider)}/files${text === '' ? '' : `?${text}`}`;
}

/** The user's readable files (and folders) at `provider`, in `folder` or matching `search`, as the service orders them. */
export function useCloudFiles(provider: string, folder: string, search: string): SWRResponse<CloudFile[], Error, undefined> {
  const client = useClient();
  const path = filesPath(provider, folder, search);
  return useTypedSWR<CloudFile[]>(
    useProtectedKey(path),
    async () => CloudFileListSchema.parse(await client.get(path)).files,
  );
}

/** One file as text. A file that is neither a document nor text is refused (422). */
export async function readCloudFile(client: ZephyrexClient, provider: string, path: string): Promise<CloudFileContent> {
  const query = new URLSearchParams({ path });
  return CloudFileReadSchema.parse(await client.get(`${servicePath(provider)}/file?${query.toString()}`)).file;
}

/**
 * Why the service could not be reached, and what the user can do about it:
 * - `connect`: they never signed in with the service's identity provider (409);
 * - `reconnect`: their sign-in did not grant reading, or the service refused it (403): sign in again;
 * - `problem`: anything else, in the server's words (a refused input, a rate limit, the service down).
 */
export type CloudRefusal = { kind: 'connect' | 'reconnect' | 'problem'; text: string };

/** `error` from a cloud read as the refusal the user sees; `serviceName` is the service in plain words. */
export function cloudRefusal<E>(error: E, serviceName: string): CloudRefusal {
  if (error instanceof RateLimitError) {
    const seconds = Math.ceil(error.retryAfterMs / MS_PER_SECOND);
    const wait = seconds > 1 ? `in ${String(seconds)} seconds` : 'in a moment';
    return { kind: 'problem', text: `${serviceName} is limiting requests. Try again ${wait}.` };
  }
  if (!(error instanceof ApiError)) {
    return { kind: 'problem', text: error instanceof Error ? error.message : `${serviceName} could not be read.` };
  }
  switch (error.status) {
    case HTTP_CONFLICT: {
      return { kind: 'connect', text: `Connect ${serviceName} to your account first.` };
    }
    case HTTP_FORBIDDEN: {
      return { kind: 'reconnect', text: error.detail };
    }
    case HTTP_NOT_FOUND:
    case HTTP_UNPROCESSABLE:
    case HTTP_BAD_GATEWAY: {
      return { kind: 'problem', text: error.detail };
    }
    default: {
      return { kind: 'problem', text: error.message };
    }
  }
}
