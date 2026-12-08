// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The one order for what extensions contribute (page slots, account-page sections): lowest
 * priority first, 50 when none is given, and registration order among equals.
 */
const DEFAULT_PRIORITY = 50;

/** An entry's priority, or the default. */
export const priorityOf = (entry: { priority?: number | undefined }): number => entry.priority ?? DEFAULT_PRIORITY;

/** A copy of `entries`, lowest priority first; equal priorities keep their order. */
export function byPriority<T extends { priority?: number | undefined }>(entries: readonly T[]): T[] {
  return [...entries].sort((a, b) => priorityOf(a) - priorityOf(b));
}
