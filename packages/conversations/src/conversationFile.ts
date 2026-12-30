// SPDX-License-Identifier: AGPL-3.0-or-later
// A conversation saved as a file and loaded again (AGInteractive#38): the server's
// `zephyrex.conversation` format, version 1. It holds names only, no ids or addresses: authors by
// a reference within the file, messages oldest first, each reply naming an earlier message.

import type { ZephyrexClient } from 'zephyrex';
import { z } from 'zod';
import { CONVERSATION_ENDPOINT, type Conversation, ConversationSchema } from './conversationsApi';
import { titleSlug } from './display';

const CONVERSATION_FILE_FORMAT = 'zephyrex.conversation';
const CONVERSATION_FILE_VERSION = 1;
export const IMPORT_ENDPOINT = `${CONVERSATION_ENDPOINT}/import`;

const stamp = z.string().nullable().optional();

export const ConversationFileSchema = z.object({
  format: z.literal(CONVERSATION_FILE_FORMAT),
  version: z.literal(CONVERSATION_FILE_VERSION),
  exported_at: stamp,
  conversation: z.object({
    name: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    is_group_chat: z.boolean(),
    created_at: stamp,
  }),
  authors: z.array(
    z.object({
      ref: z.string(),
      kind: z.enum(['user', 'agent']),
      name: z.string(),
      /** The name only comes from a file someone loaded: no account here vouches for it. */
      imported: z.boolean().optional(),
    }),
  ),
  messages: z.array(
    z.object({
      ref: z.string(),
      author: z.string(),
      parent: z.string().nullable(),
      content: z.string(),
      written_at: stamp,
      edited_at: stamp,
      /** In a shared copy: the message was edited after it was shared, and its text is not given. */
      withheld: z.boolean().optional(),
    }),
  ),
});
export type ConversationFile = z.infer<typeof ConversationFileSchema>;

const exportPath = (conversationId: string): string =>
  `${CONVERSATION_ENDPOINT}/${encodeURIComponent(conversationId)}/export`;

/** The conversation as a file. The server answers 404 when the user can't read it and 409 past 10000 messages. */
export async function exportConversation(client: ZephyrexClient, conversationId: string): Promise<ConversationFile> {
  return ConversationFileSchema.parse(await client.get(exportPath(conversationId)));
}

/**
 * Loads `file` as a new conversation owned by the user, all of it or nothing; resolves to that
 * conversation (a bare object, not in an envelope). The server answers 422 for a file that makes no sense.
 */
export async function importConversation(client: ZephyrexClient, file: ConversationFile): Promise<Conversation> {
  return ConversationSchema.parse(await client.post(IMPORT_ENDPOINT, file));
}

/** Why a chosen file can't be loaded, before it is sent: not JSON, or not a conversation file this app reads. */
export function readConversationFile(text: string): ConversationFile | string {
  try {
    const file = ConversationFileSchema.safeParse(JSON.parse(text));
    return file.success ? file.data : 'That file is not a saved conversation this app can load.';
  } catch {
    return 'That file is not a saved conversation: it is not JSON.';
  }
}

/** A file name for a saved conversation, after its title. */
export const conversationFileName = (title: string): string => `${titleSlug(title)}.conversation.json`;
