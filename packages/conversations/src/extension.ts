// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { conversationsExtension as registered } from 'zephyrex/extensions';
import { ConversationPage } from './ConversationPage';
import { ConversationsPage } from './ConversationsPage';
import { CONVERSATIONS_PATH } from './routes';
import { SharedConversationPage } from './SharedConversationPage';
import { SHARED_PATH } from './shareApi';

/** The conversations client extension with its pages and menu entry, for an app's `extensions`. */
export const conversationsExtension: ZephyrexClientExtension = {
  ...registered,
  privateRoutes: [CONVERSATIONS_PATH],
  // A share link carries its token in the address: no Referer leaves its page, not even the origin.
  noReferrerRoutes: [SHARED_PATH],
  pages: [
    { path: CONVERSATIONS_PATH, component: ConversationsPage },
    { path: `${CONVERSATIONS_PATH}/:conversationId`, component: ConversationPage },
    // Open to anyone: what a share link shows needs no account.
    { path: SHARED_PATH, component: SharedConversationPage },
  ],
  navItems: [{ title: 'Conversations', url: CONVERSATIONS_PATH }],
};
