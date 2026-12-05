// SPDX-License-Identifier: AGPL-3.0-or-later
import { z } from 'zod';
import type { JsonRecord, JsonValue, Versioned, ZephyrexClient } from './client';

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

/** Create, change and delete one resource's rows over the session client. */
export interface RecordApi<T extends RecordRow, New extends JsonRecord = Partial<T>> {
  /** Where row `id` is: `${endpoint}/${id}`, the id encoded. */
  path: (id: string) => string;
  /** Stores a new row; resolves to the row as the server stored it. */
  create: (client: ZephyrexClient, row: New) => Promise<T>;
  /**
   * Writes `changes` over `seen`, guarded by its version (If-Match): a row changed since it was read
   * is refused with StaleWriteError, as every write through the client is. Resolves to the stored row.
   */
  update: (client: ZephyrexClient, seen: T, changes: Partial<T>) => Promise<T>;
  /** Deletes `seen`, guarded by its version like `update`. */
  remove: (client: ZephyrexClient, seen: T) => Promise<void>;
}

/**
 * The writes every resource route takes, built once per resource: the body is the row wrapped in
 * `{ [resource]: … }`, and the answer, from the server or a lite edition, is the stored row in the
 * same envelope. Use it inside the package's own hooks, with `useGuardedSave` for edits that may
 * conflict and `useWrites` for the busy, failure and undo states; it replaces neither.
 */
export function recordApi<T extends RecordRow, New extends JsonRecord = Partial<T>>({
  endpoint,
  resource,
  schema,
}: RecordApiOptions<T>): RecordApi<T, New> {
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
  return {
    path,
    create: async (client, row) => stored(await client.post(endpoint, { [resource]: row })),
    update: async (client, seen, changes) => stored(await client.put(path(seen.id), { [resource]: changes }, seen)),
    remove: async (client, seen): Promise<void> => {
      await client.delete(path(seen.id), seen);
    },
  };
}
