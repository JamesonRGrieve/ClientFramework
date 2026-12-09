// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from '../types';

/** What a registry entry declares, as plain data a test compares: no components, only their places. */
export interface EntryShape {
  name: string;
  serverExtension: string | undefined;
  displayName: string | undefined;
  /** The route paths it registers. */
  pages: string[];
  /** Each sidebar entry, as `title -> url`. */
  nav: string[];
  /** Each management tab, as `id` or `id (role)` when it sets requireRole. */
  tabs: string[];
}

/**
 * An entry's shape: its pairing with the server, its title, and where it shows up (pages, nav,
 * management tabs and their roles). Each entry's sibling test pins its own, so a change to any of
 * them is a change a test names.
 */
export function entryShape(entry: ZephyrexClientExtension): EntryShape {
  return {
    name: entry.name,
    serverExtension: entry.serverExtension,
    displayName: entry.displayName,
    pages: (entry.pages ?? []).map((page) => page.path),
    nav: (entry.navItems ?? []).map((item) => `${item.title} -> ${item.url}`),
    tabs: (entry.managementTabs ?? []).map((tab) =>
      tab.requireRole === undefined ? tab.id : `${tab.id} (${tab.requireRole})`,
    ),
  };
}
