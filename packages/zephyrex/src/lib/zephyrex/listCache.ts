// SPDX-License-Identifier: AGPL-3.0-or-later
import type { JsonRecord } from './client';

/** A mounted `useList`, as a write to its resource reaches it. */
export interface ListHandle {
  /** The row as the server stored it: patched into the list, or the list asked again when it cannot tell. */
  put: (row: JsonRecord) => void;
  /** Row `id` is gone. */
  drop: (id: string) => void;
  /** Ask the server again: a write failed, so the cached rows may be out of date. */
  refresh: () => void;
}

/** The mounted lists, by `client.url(endpoint)`: every query of one resource under its one route. */
const mounted = new Map<string, Set<ListHandle>>();

/** Hands `handle` the writes to the resource at `route` until the returned function is called. */
export function watchList(route: string, handle: ListHandle): () => void {
  const handles = mounted.get(route) ?? new Set<ListHandle>();
  handles.add(handle);
  mounted.set(route, handles);
  return () => {
    handles.delete(handle);
    if (handles.size === 0) {
      mounted.delete(route);
    }
  };
}

/** The lists mounted on the resource at `route`. */
export function listsOn(route: string): ListHandle[] {
  return [...(mounted.get(route) ?? [])];
}
