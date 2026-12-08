// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from 'zod';
import { ApiError, type ListOptions, type ZephyrexClient } from './client';

/** What changed on a list since a cursor: rows to put in, ids to take out, and where to ask from next. */
export interface Changes<T> {
  /** Rows created or changed since, in full. */
  upserts: T[];
  /** Rows deleted since: from a changes feed; a changed-since list read (`listChanges`) has none. */
  deletedIds: string[];
  /** The newest version among what came back (the server's clock), or null when nothing did. */
  cursor: string | null;
}

/** Asks for what changed since `cursor`. */
export type FetchChanges<T> = (cursor: string) => Promise<Changes<T>>;

/** How far before the cursor a changed-since read starts, so a row stored in the same second isn't missed. */
const CHANGES_OVERLAP_MS = 1000;

/** How long a page can be away before it reads the whole list again: deletions only show in a full read. */
export const FULL_REREAD_AFTER_MS = 600_000;

const ZONED = /(?:z|[+-]\d\d:?\d\d)$/i;

/** A version to the whole second, the part a toISOString keeps before its fraction. */
const WHOLE_SECONDS = 'YYYY-MM-DDTHH:MM:SS';

/** `version` as the server writes it: UTC with no zone suffix. A zoned value is moved to UTC. */
const unzoned = (version: string): string => (ZONED.test(version) ? new Date(version).toISOString().slice(0, -1) : version);

/**
 * `cursor` less the overlap, as the server's `updated_at__after` filter reads it: UTC as
 * `YYYY-MM-DDTHH:MM:SS[.ffffff]`, with no zone suffix (a `Z` is not parsed today and falls back to
 * comparing strings). The fraction is kept as the server wrote it, microseconds included.
 */
export function changedSince(cursor: string): string {
  const version = unzoned(cursor);
  const dot = version.indexOf('.');
  const whole = dot === -1 ? version : version.slice(0, dot);
  const fraction = dot === -1 ? '' : version.slice(dot);
  const earlier = new Date(Date.parse(`${whole}Z`) - CHANGES_OVERLAP_MS).toISOString();
  return `${earlier.slice(0, WHOLE_SECONDS.length)}${fraction}`;
}

/** A row's version: `updated_at`, else `created_at`, as the server wrote it; null when it has neither. */
function versionOf<T>(row: T): string | null {
  if (typeof row !== 'object' || row === null) {
    return null;
  }
  const updated = 'updated_at' in row ? row.updated_at : null;
  const created = 'created_at' in row ? row.created_at : null;
  if (typeof updated === 'string') {
    return unzoned(updated);
  }
  return typeof created === 'string' ? unzoned(created) : null;
}

/**
 * The newest version among `rows` and `since`: the cursor for the next changed-since read. Versions
 * in the server's one format compare as text.
 */
export function newestVersion<T>(rows: readonly T[], since: string | null = null): string | null {
  let newest = since;
  for (const row of rows) {
    const version = versionOf(row);
    if (version !== null && (newest === null || version > newest)) {
      newest = version;
    }
  }
  return newest;
}

/**
 * The changed-since read the list routes take today: the list's own query plus
 * `updated_at__after`, from the cursor less a second. Deleted rows never appear in it, so
 * `deletedIds` is empty and a full read catches them. The default for a list with a query, or a
 * route without a changes feed (see `changesFeed`).
 */
export function listChanges<T>(
  client: ZephyrexClient,
  endpoint: string,
  plural: string,
  schema: z.ZodType<T>,
  params: Record<string, string> = {},
  options: ListOptions = {},
): FetchChanges<T> {
  return async (cursor) => {
    const upserts = await client.list(
      endpoint,
      plural,
      schema,
      { ...params, updated_at__after: changedSince(cursor) },
      options,
    );
    return { upserts, deletedIds: [], cursor: newestVersion(upserts, cursor) };
  };
}

/** How many changes one page of a changes feed carries: the most the server gives (1 to 500). */
const FEED_PAGE = '500';
/** A top-level resource's route, `/v1/<resource>`: the only routes with a changes feed. */
const TOP_LEVEL = /^\/v1\/[^/]+$/;
/** Answers that mean this server has no feed on a route, or refuses the read (an old server). */
const NOT_FOUND = 404;
const METHOD_NOT_ALLOWED = 405;
const UNPROCESSABLE = 422;
const NO_FEED = new Set([NOT_FOUND, METHOD_NOT_ALLOWED, UNPROCESSABLE]);
/** Routes found without a feed, by full URL: asked by `updated_at__after` for the rest of the session. */
const withoutFeed = new Set<string>();

/** A row as a feed sends it: whatever the resource's record holds, with its id. */
const FeedRecordSchema = z.looseObject({ id: z.string() });
type FeedRecord = z.infer<typeof FeedRecordSchema>;

const FeedPageSchema = z.object({
  changes: z.array(
    z.union([
      z.object({ changed_at: z.string(), record: FeedRecordSchema }),
      z.object({ id: z.string(), deleted_at: z.string() }),
    ]),
  ),
  next: z.string().nullable(),
});

/**
 * The changes feed, `GET <endpoint>/changes`: every row changed since the cursor, and every row
 * deleted since, oldest first, followed page by page (`after`, the server's opaque `next`) with
 * `since` held. A row changed and then deleted in the window ends deleted; deleted and then restored
 * ends in. The next cursor is the newest change the feed reported.
 *
 * Only a top-level resource with no query has a feed, and a list of deleted rows doesn't read it:
 * the feed takes no filters, and manager-scoped and nested routes have none. Those read
 * `listChanges`, as does a route whose feed answers 404, 405 or 422 (a server without it), which
 * is remembered for the session.
 */
export function changesFeed<T>(
  client: ZephyrexClient,
  endpoint: string,
  plural: string,
  schema: z.ZodType<T>,
  params: Record<string, string> = {},
  options: ListOptions = {},
): FetchChanges<T> {
  const filtered = listChanges(client, endpoint, plural, schema, params, options);
  // A list that keeps deleted rows reads them by the list's own query, never as the feed's deletions.
  if (Object.keys(params).length > 0 || !TOP_LEVEL.test(endpoint) || options.includeDeleted === true) {
    return filtered;
  }
  const route = client.url(endpoint);
  return async (cursor) => {
    if (withoutFeed.has(route)) {
      return filtered(cursor);
    }
    try {
      return await readFeed(client, `${endpoint}/changes`, schema, cursor, options);
    } catch (error) {
      if (error instanceof ApiError && NO_FEED.has(error.status)) {
        withoutFeed.add(route);
        return filtered(cursor);
      }
      throw error;
    }
  };
}

/** Follows the feed at `path` from `cursor` until its `next` is null, keeping each row's last change. */
async function readFeed<T>(
  client: ZephyrexClient,
  path: string,
  schema: z.ZodType<T>,
  cursor: string,
  { signal }: ListOptions,
): Promise<Changes<T>> {
  // Each row's last change: its record, or null when its last change deleted it.
  const last = new Map<string, FeedRecord | null>();
  let newest = cursor;
  const since = `${changedSince(cursor)}Z`;
  let after: string | null = null;
  do {
    const query: Record<string, string> = { since, limit: FEED_PAGE, ...(after === null ? {} : { after }) };
    // eslint-disable-next-line no-await-in-loop -- each page names the next
    const page = FeedPageSchema.parse(await client.get(path, query, signal === undefined ? {} : { signal }));
    for (const change of page.changes) {
      if ('record' in change) {
        last.set(change.record.id, change.record);
        newest = newestVersion([{ updated_at: change.changed_at }], newest) ?? newest;
      } else {
        last.set(change.id, null);
        newest = newestVersion([{ updated_at: change.deleted_at }], newest) ?? newest;
      }
    }
    ({ next: after } = page);
  } while (after !== null);
  const upserts: T[] = [];
  const deletedIds: string[] = [];
  for (const [rowId, record] of last) {
    if (record === null) {
      deletedIds.push(rowId);
    } else {
      upserts.push(schema.parse(record));
    }
  }
  return { upserts, deletedIds, cursor: newest };
}
