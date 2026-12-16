// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback, useMemo } from 'react';
import type { SWRResponse } from 'swr';
import {
  type GuardedSave,
  type RecordApi,
  recordApi,
  useClient,
  useGuardedSave,
  useList,
  type ZephyrexClient,
} from 'zephyrex';
import { type HealthRow, newestFirst, type RecordType } from './records';

/** The writes to `type`'s records, each taken through by the lists of them shown. */
const recordsOf = <T extends HealthRow>(type: RecordType<T>): RecordApi<T> =>
  recordApi<T>({ endpoint: type.endpoint, resource: type.single, schema: type.schema });

/** Every record of `type` the signed-in user has, newest first. */
export function useRecords<T extends HealthRow>(type: RecordType<T>): SWRResponse<T[], Error, undefined> {
  return useList(type.endpoint, type.envelope, type.schema, { sort: newestFirst(type) });
}

/** Records a new `type` row; resolves to what the server stored. */
export async function createRecord<T extends HealthRow>(
  client: ZephyrexClient,
  type: RecordType<T>,
  values: Partial<T>,
): Promise<T> {
  return recordsOf(type).create(client, values);
}

export interface RecordActions<T> {
  /** `update.save(row, changes)`: change a record, guarded by the row it was opened on. */
  update: GuardedSave<T>;
  /** `remove.save(row, {})`: delete a record, guarded by it as seen. */
  remove: GuardedSave<T>;
}

/** The writes to `type`'s records; the lists of them shown take each write through. */
export function useRecordActions<T extends HealthRow>(type: RecordType<T>): RecordActions<T> {
  const client = useClient();
  const records = useMemo(() => recordsOf(type), [type]);
  const update = useCallback(
    async (seen: T, changes: Partial<T>): Promise<void> => {
      await records.update(client, seen, changes);
    },
    [client, records],
  );
  const remove = useCallback(
    async (seen: T): Promise<void> => {
      await records.remove(client, seen);
    },
    [client, records],
  );
  return { update: useGuardedSave(update, type.schema), remove: useGuardedSave(remove, type.schema) };
}
