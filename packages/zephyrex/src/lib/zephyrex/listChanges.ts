// SPDX-License-Identifier: AGPL-3.0-or-later
import type { z } from 'zod';
import type { ListOptions, ZephyrexClient } from './client';

/** What changed on a list since a cursor: rows to put in, ids to take out, and where to ask from next. */
export interface Changes<T> {
  /** Rows created or changed since, in full. */
  upserts: T[];
  /** Rows deleted since. Empty until the server's changes route sends them. */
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
 * `deletedIds` is empty and a full read catches them. When the server's
 * `/v1/<resource>/changes` stream lands, this is the one place that changes.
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
