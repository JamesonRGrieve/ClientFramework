// SPDX-License-Identifier: AGPL-3.0-or-later
// The server's external_vtt stream: a Foundry world's live changes, for the members of the campaign on
// it. A notice says what changed and to which document, never the change itself, so whoever shows the
// document reads it again under their own access. Nothing is replayed: every (re)connect reads again.
'use client';

import { useCallback } from 'react';
import { useSWRConfig } from 'swr';
import { type EventFrame, type EventStreamStatus, useClient, useEventStream } from 'zephyrex';
import { z } from 'zod';

export const EXTERNAL_VTT_ENDPOINT = '/v1/external_vtt';

const VTT_EVENT = 'vtt';
const REVOKED_EVENT = 'revoked';
const STREAM_EVENTS = [VTT_EVENT, REVOKED_EVENT] as const;
const FVTT_PREFIX = 'fvtt';

/** A world's stream. */
export const worldStreamPath = (worldId: string): string => `${EXTERNAL_VTT_ENDPOINT}/${encodeURIComponent(worldId)}/stream`;

/**
 * One `vtt` notice: what happened (`type`: a roll, a chat line, a token moved, an actor updated…) and,
 * when it concerns one, the document's type and its id (`fvtt:<world>:<Foundry UUID>`).
 */
export const VttNoticeSchema = z.object({
  type: z.string(),
  document_type: z.string().nullable().optional(),
  document_id: z.string().nullable().optional(),
  at: z.string().nullable().optional(),
});
export type VttNotice = z.infer<typeof VttNoticeSchema>;

/**
 * Whether a cached read's key names `id`, in its path or its query: a key is the read's URL on this
 * API (`client.url(path, params)`). A key elsewhere, or one that can't be decoded, names nothing.
 */
export function keyNames<K>(key: K, base: string, id: string): boolean {
  if (typeof key !== 'string' || !key.startsWith(base)) {
    return false;
  }
  try {
    return decodeURIComponent(key.slice(base.length)).includes(id);
  } catch {
    return false;
  }
}

export interface WorldEventsOptions {
  /** Each notice, after the cached reads naming its document were asked again: for reads keyed otherwise. */
  onNotice?: ((notice: VttNotice) => void) | undefined;
  /** On every (re)connect, after the reads naming the world were asked again: re-read what the view shows. */
  onResync?: (() => void) | undefined;
  /** False to open nothing. Default true. */
  enabled?: boolean;
}

export interface WorldEvents {
  status: EventStreamStatus;
  /**
   * The user is no longer a member of the campaign on the world: the server said `revoked` and ended
   * the stream. Nothing more will come; the view ends.
   */
  revoked: boolean;
}

/**
 * Follows a Foundry world's stream (`GET /v1/external_vtt/{world_id}/stream`). A `vtt` notice asks
 * again every cached read whose URL names its document's id, or, for a notice naming no document,
 * every read naming the world. Every (re)connect asks again every read naming the world. A `revoked`
 * frame ends the stream for good.
 *
 * Someone who isn't a member is refused (404) just as for a world that doesn't exist, and the stream
 * waits and tries again (1 s doubling to 60 s): there is no read that tells them apart.
 */
export function useWorldEvents(
  worldId: string | null,
  { onNotice, onResync, enabled = true }: WorldEventsOptions = {},
): WorldEvents {
  const client = useClient();
  const { mutate } = useSWRConfig();

  const refresh = useCallback(
    (id: string): void => {
      const base = client.url('');
      void mutate((key) => keyNames(key, base, id));
    },
    [client, mutate],
  );

  const handle = useCallback(
    ({ event, data }: EventFrame): 'end' | undefined => {
      if (event === REVOKED_EVENT) {
        return 'end';
      }
      const notice = VttNoticeSchema.safeParse(data);
      if (event !== VTT_EVENT || !notice.success || worldId === null) {
        return undefined;
      }
      refresh(notice.data.document_id ?? `${FVTT_PREFIX}:${worldId}:`);
      onNotice?.(notice.data);
      return undefined;
    },
    [onNotice, refresh, worldId],
  );

  const reconnected = useCallback((): void => {
    if (worldId !== null) {
      refresh(`${FVTT_PREFIX}:${worldId}:`);
    }
    onResync?.();
  }, [onResync, refresh, worldId]);

  const path = worldId === null ? null : worldStreamPath(worldId);
  const status = useEventStream(path, handle, { events: STREAM_EVENTS, onReconnect: reconnected, enabled });
  // The stream ends only on `revoked`: a refusal is waited out and tried again.
  return { status, revoked: status === 'ended' };
}
