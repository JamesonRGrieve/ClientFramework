// SPDX-License-Identifier: AGPL-3.0-or-later
import { linkTo, MESSAGE_PARAM } from 'zephyrex';

/** Where the conversation pages mount in the app (the extension's routes and links). */
export const CONVERSATIONS_PATH = '/conversations';

/**
 * The name the conversation page takes injected content under (an extension's `pageSlots`): its
 * `after` slots follow the page's own cards and are handed `{ conversationId }`.
 */
export const CONVERSATION_PAGE = 'conversation';

export const conversationPagePath = (conversationId: string): string =>
  `${CONVERSATIONS_PATH}/${encodeURIComponent(conversationId)}`;

/** A link that opens a conversation at one of its messages: `?message=<id>` on the conversation's page. */
export const messageLinkPath = (conversationId: string, messageId: string): string =>
  linkTo(conversationPagePath(conversationId), MESSAGE_PARAM, messageId);
