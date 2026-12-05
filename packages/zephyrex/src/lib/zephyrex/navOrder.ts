// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Role } from './hooks';
import type { NavItemDefinition } from './types';

/**
 * The sidebar's entries in the app's order. One entry per url, the first listed: the app's own
 * `navItems` come before each extension's, so an app that lists a page itself replaces the
 * extension's entry for it (its own title and group) with no config. Then `hidden` urls are
 * dropped (a page not to show at all), the urls `order` names come first, in its order, and every
 * other entry stays where it was. Only top-level entries are moved or dropped; an entry keeps its
 * children.
 */
export function orderNav(
  items: readonly NavItemDefinition[],
  { order = [], hidden = [] }: { order?: readonly string[] | undefined; hidden?: readonly string[] | undefined },
): NavItemDefinition[] {
  const shown = items.filter(
    (item, index) => !hidden.includes(item.url) && items.findIndex((other) => other.url === item.url) === index,
  );
  const named = order.flatMap((url) => shown.filter((item) => item.url === url));
  return [...named, ...shown.filter((item) => !order.includes(item.url))];
}

/**
 * The entries `role` may see: an entry with a `role` shows only to someone holding it, as
 * `RequireRole` decides (`'admin'` takes an admin or a superadmin, `'superadmin'` only a superadmin),
 * and hides its children with it. Not a security boundary: the pages guard themselves.
 */
export function navForRole(
  items: readonly NavItemDefinition[],
  role: Pick<Role, 'isAdmin' | 'isSuperAdmin'>,
): NavItemDefinition[] {
  return items.flatMap((item) => {
    if ((item.role === 'admin' && !role.isAdmin) || (item.role === 'superadmin' && !role.isSuperAdmin)) {
      return [];
    }
    return item.children === undefined ? [item] : [{ ...item, children: navForRole(item.children, role) }];
  });
}
