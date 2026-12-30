// SPDX-License-Identifier: AGPL-3.0-or-later
import { createElement, type ReactElement } from 'react';
import type { ZephyrexClientExtension } from 'zephyrex';
import { gatheringsExtension as registered } from 'zephyrex/extensions';
import { GatheringsPage } from './GatheringsPage';
import { GATHERINGS_PATH } from './routes';

/** Gatherings as the extension mounts them: an app that knows people mounts its own page, passing whom to invite. */
export function GatheringsRoute(): ReactElement {
  return createElement(GatheringsPage);
}

/** The gatherings client extension with its page and menu entry, for an app's `extensions`. */
export const gatheringsExtension: ZephyrexClientExtension = {
  ...registered,
  privateRoutes: [GATHERINGS_PATH],
  pages: [{ path: GATHERINGS_PATH, component: GatheringsRoute }],
  navItems: [{ title: 'Gatherings', url: GATHERINGS_PATH }],
};
