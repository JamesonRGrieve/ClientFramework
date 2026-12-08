// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from 'zod';
import type { JsonRecord, JsonValue, Versioned, ZephyrexClient } from './client';
import { type ListHandle, listsOn } from './listCache';

/** A stored row: its id, its version (sent back as If-Match on every change) and JSON fields. */
export type RecordRow = Versioned & JsonRecord & { readonly id: string };

export interface RecordApiOptions<T extends RecordRow> {
  /** The resource's route, e.g. `/v1/webhook-subscription`. */
  endpoint: string;
  /** The singular body key the route reads and answers with, e.g. `webhook_subscription`. */
  resource: string;
  /** One row's shape. */
  schema: z.ZodType<T>;
}

/**
 * Create, change and delete one resource's rows over the session client. `T` is a row as read;
 * `Create` is what a new row is sent with, and `Update` what a change may send (any part of
 * `Create` unless given). A write-only field, such as a recovery answer, belongs in `Create` and
 * not in `T`; a read-only one, such as `created_at`, only in `T`, so a write can't send it.
 */
export interface RecordApi<
  T extends RecordRow,
  Create extends JsonRecord = Partial<T>,
  Update extends JsonRecord = Partial<Create>,
> {
  /** Where row `id` is: `${endpoint}/${id}`, the id encoded. */
  path: (id: string) => string;
  /** Stores a new row; resolves to the row as the server stored it. */
  create: (client: ZephyrexClient, row: Create) => Promise<T>;
  /**
   * Writes `changes` over `seen`, guarded by its version (If-Match): a row changed since it was read
   * is refused with StaleWriteError, as every write through the client is. Resolves to the stored row.
   */
  update: (client: ZephyrexClient, seen: T, changes: Update) => Promise<T>;
  /** Deletes `seen`, guarded by its version like `update`. */
  remove: (client: ZephyrexClient, seen: T) => Promise<void>;
}

/**
 * The writes every resource route takes, built once per resource: the body is the row wrapped in
 * `{ [resource]: … }`, and the answer, from the server or a lite edition, is the stored row in the
 * same envelope. Use it inside the package's own hooks, with `useGuardedSave` for edits that may
 * conflict and `useWrites` for the busy, failure and undo states; it replaces neither.
 *
 * Every `useList` of the same endpoint that is mounted takes the write through: the stored row is
 * patched into its cached rows (in its sort order), a deleted row leaves them, and nothing is
 * fetched again. A list whose query the row can't be checked against asks again instead, as does
 * every list after a failed write. So a hook that writes through this needs no `mutate()` after.
 *
 * A write the database refuses rejects with an ApiError that says why: `fieldErrors` holds a
 * problem per field for a unique clash or a missing value (show it beside the field, or pass the
 * write to `useWriteNotice().settle`, whose `fields` does), and a delete of a row others still refer
 * to reads as a plain "still in use" message. A stale write is still a StaleWriteError (412).
 */
export function recordApi<
  T extends RecordRow,
  Create extends JsonRecord = Partial<T>,
  Update extends JsonRecord = Partial<Create>,
>({ endpoint, resource, schema }: RecordApiOptions<T>): RecordApi<T, Create, Update> {
  const envelope = z.object({ [resource]: schema });
  const stored = (answer: JsonValue): T => {
    const row = new Map(Object.entries(envelope.parse(answer))).get(resource);
    if (row === undefined) {
      // The schema requires the key, so a parsed envelope always has it.
      throw new Error(`The answer from ${endpoint} has no ${resource}`);
    }
    return row;
  };
  const path = (id: string): string => `${endpoint}/${encodeURIComponent(id)}`;
  /**
   * `write`, then `landed` on every list of this resource that is mounted: the stored row goes into
   * the cached rows, so no list asks the server again. A failed write (StaleWriteError among them)
   * leaves the lists unsure what is stored, so they ask again instead.
   */
  const through = async <R>(
    client: ZephyrexClient,
    write: () => Promise<R>,
    landed: (list: ListHandle, result: R) => void,
  ): Promise<R> => {
    const lists = (): ListHandle[] => listsOn(client.url(endpoint));
    try {
      const result = await write();
      for (const list of lists()) {
        landed(list, result);
      }
      return result;
    } catch (error) {
      for (const list of lists()) {
        list.refresh();
      }
      throw error;
    }
  };
  return {
    path,
    create: async (client, row) =>
      through(
        client,
        async () => stored(await client.post(endpoint, { [resource]: row })),
        (list, created) => {
          list.put(created);
        },
      ),
    update: async (client, seen, changes) =>
      through(
        client,
        async () => stored(await client.put(path(seen.id), { [resource]: changes }, seen)),
        (list, updated) => {
          list.put(updated);
        },
      ),
    remove: async (client, seen): Promise<void> =>
      through(
        client,
        async () => {
          await client.delete(path(seen.id), seen);
        },
        (list) => {
          list.drop(seen.id);
        },
      ),
  };
}
