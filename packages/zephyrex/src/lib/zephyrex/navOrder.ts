// SPDX-License-Identifier: AGPL-3.0-or-later
import type { NavItemDefinition } from './types';

/**
 * The sidebar's entries in the app's order: `hidden` urls dropped (an extension's own entry the app
 * lists elsewhere, or not at all), then the urls `order` names, in its order, then every other
 * entry where it was. Only top-level entries are moved or dropped; an entry keeps its children.
 */
export function orderNav(
  items: readonly NavItemDefinition[],
  { order = [], hidden = [] }: { order?: readonly string[] | undefined; hidden?: readonly string[] | undefined },
): NavItemDefinition[] {
  const shown = items.filter((item) => !hidden.includes(item.url));
  const named = order.flatMap((url) => shown.filter((item) => item.url === url));
  return [...named, ...shown.filter((item) => !order.includes(item.url))];
}
