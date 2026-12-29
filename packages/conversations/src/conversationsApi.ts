// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import {
  ApiError,
  type GuardedSave,
  recordApi,
  serverInstant,
  useClient,
  useGuardedSave,
  useList,
  useProtectedKey,
  useTypedSWR,
  type ZephyrexClient,
} from 'zephyrex';
import { PersonSchema } from 'zephyrex/pages/team';
import { z } from 'zod';

export const CONVERSATION_ENDPOINT = '/v1/conversation';
export const PARTICIPANT_ENDPOINT = '/v1/conversation/user';
export const MESSAGE_ENDPOINT = '/v1/message';
export const DIRECT_ENDPOINT = `${CONVERSATION_ENDPOINT}/direct`;
export const VOICE_ENDPOINT = `${MESSAGE_ENDPOINT}/voice`;

const HTTP_NOT_FOUND = 404;
/** How often an open conversation asks for new messages (the server pushes none). */
const MESSAGE_REFRESH_MS = 5000;
/** Who wrote a message, or is seated in a conversation: the user, as the requester may see them. */
const WITH_USER = { include: 'user' };

const optionalText = z.string().nullable().optional();
/** The user behind a row, when the requester may see them; null when they may not. */
const includedUser = PersonSchema.nullable().optional();

export const ConversationSchema = z.object({
  id: z.string(),
  name: optionalText,
  description: optionalText,
  is_group_chat: z.boolean(),
  /** The owner: the only one who deletes it or removes others. */
  user_id: optionalText,
  team_id: optionalText,
  // The row's version, sent back verbatim as If-Match on every change.
  created_at: optionalText,
  updated_at: optionalText,
});
export type Conversation = z.infer<typeof ConversationSchema>;

/** A seat in a conversation (a conversation_user row). Removing someone is guarded by this row's version. */
export const ParticipantSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  user_id: z.string(),
  user: includedUser,
  /** The seat's holder keeps the conversation among their favourites (their own choice, no one else's). */
  favourite: z.boolean().optional(),
  created_at: optionalText,
  updated_at: optionalText,
});
export type Participant = z.infer<typeof ParticipantSchema>;

export const MessageSchema = z.object({
  id: z.string(),
  conversation_id: z.string(),
  /** The message this replies to. */
  parent_id: optionalText,
  content: z.string(),
  /** The author; none for an agent's message. */
  user_id: optionalText,
  user: includedUser,
  /** Set by the server when the author edits the text. */
  edited_at: optionalText,
  /**
   * For a message loaded from a file: the name the file gives its author. The file can claim any
   * name, and `user_id` is then only whoever loaded it, so such a message is never shown as theirs.
   */
  imported_author: optionalText,
  /** For a message loaded from a file: when the file says it was written. */
  written_at: optionalText,
  created_at: optionalText,
  updated_at: optionalText,
});
export type Message = z.infer<typeof MessageSchema>;

/** Whether a message came from a loaded file rather than being posted here. */
export const isImported = ({ imported_author: author }: Pick<Message, 'imported_author'>): boolean => (author ?? '') !== '';

/** When a message was written: the file's time for an imported one, else when it was posted. */
export const writtenAt = (
  message: Pick<Message, 'imported_author' | 'written_at' | 'created_at'>,
): string | null | undefined => (isImported(message) ? (message.written_at ?? message.created_at) : message.created_at);

const ConversationEnvelopeSchema = z.object({ conversation: ConversationSchema });

const segment = encodeURIComponent;
const conversationPath = (id: string): string => `${CONVERSATION_ENDPOINT}/${segment(id)}`;
const participantsPath = (conversationId: string): string => `${conversationPath(conversationId)}/participants`;

/** A group chat is made with its words; a change renames or redescribes it. */
const conversationRecords = recordApi<
  Conversation,
  { name: string; description: string | null; is_group_chat: boolean },
  Partial<Pick<Conversation, 'name' | 'description'>>
>({ endpoint: CONVERSATION_ENDPOINT, resource: 'conversation', schema: ConversationSchema });
/** A message is posted in a conversation, replying to another when given; a change edits only its text. */
const messageRecords = recordApi<
  Message,
  { conversation_id: string; content: string; parent_id?: string },
  { content?: string | undefined }
>({ endpoint: MESSAGE_ENDPOINT, resource: 'message', schema: MessageSchema });

/** Where a row with no timestamp sorts: before every other. */
const NO_TIME = '1970-01-01T00:00:00';
const millis = (at: string | null | undefined): number => serverInstant(at ?? NO_TIME).getTime();

/** A row's last change (its creation if never changed). */
const changedAt = ({ updated_at: updated, created_at: created }: Pick<Conversation, 'created_at' | 'updated_at'>): number =>
  millis(updated ?? created);

const sentAt = ({ created_at: created }: Pick<Message, 'created_at'>): number => millis(created);

/** Every conversation the user is in, the most recently changed first. */
export function useConversations(): SWRResponse<Conversation[], Error, undefined> {
  return useList(CONVERSATION_ENDPOINT, 'conversations', ConversationSchema, {
    sort: (a, b) => changedAt(b) - changedAt(a),
  });
}

/** One conversation, or `null` when it doesn't exist or the user isn't in it (the server answers 404 for both). */
export function useConversation(id: string): SWRResponse<Conversation | null, Error, undefined> {
  const client = useClient();
  return useTypedSWR<Conversation | null>(useProtectedKey(conversationPath(id)), async () => {
    try {
      return ConversationEnvelopeSchema.parse(await client.get(conversationPath(id))).conversation;
    } catch (error) {
      if (error instanceof ApiError && error.status === HTTP_NOT_FOUND) {
        return null;
      }
      throw error;
    }
  });
}

/**
 * Who is in a conversation, read at its own participants route (or, with no id, in every conversation
 * the user is in), each with their user as the viewer may see them.
 */
export function useParticipants(conversationId?: string): SWRResponse<Participant[], Error, undefined> {
  // The server has no cross-conversation participants route yet, so the no-id read stays on the flat one.
  const endpoint = conversationId === undefined ? PARTICIPANT_ENDPOINT : participantsPath(conversationId);
  return useList(endpoint, 'conversation_users', ParticipantSchema, { params: WITH_USER });
}

/** A conversation's messages, oldest first, with their authors; asked again every few seconds. */
export function useMessages(conversationId: string): SWRResponse<Message[], Error, undefined> {
  return useList(MESSAGE_ENDPOINT, 'messages', MessageSchema, {
    params: { conversation_id: conversationId, ...WITH_USER },
    sort: (a, b) => sentAt(a) - sentAt(b),
    swr: { refreshInterval: MESSAGE_REFRESH_MS },
  });
}

/** Starts a group chat owned by the user; resolves to what the server stored. */
export async function createGroupChat(
  client: ZephyrexClient,
  chat: { name: string; description: string | null },
): Promise<Conversation> {
  return conversationRecords.create(client, { ...chat, is_group_chat: true });
}

/**
 * The direct conversation between the user and `otherUserId` (made if there is none), with
 * `firstMessage` posted into it when given. The other user must be one the user can see.
 */
export async function openDirectMessage(
  client: ZephyrexClient,
  otherUserId: string,
  firstMessage: string | null,
): Promise<Conversation> {
  return ConversationEnvelopeSchema.parse(
    await client.post(DIRECT_ENDPOINT, { other_user_id: otherUserId, initial_message: firstMessage }),
  ).conversation;
}

/** Posts a message as the user, replying to `parentId` when given; resolves to what the server stored. */
export async function sendMessage(
  client: ZephyrexClient,
  conversationId: string,
  content: string,
  parentId: string | null,
): Promise<Message> {
  return messageRecords.create(client, {
    conversation_id: conversationId,
    content,
    ...(parentId === null ? {} : { parent_id: parentId }),
  });
}

/**
 * Posts a recording (base64) as the user's message, replying to `parentId` when given. The server
 * transcribes it through the AI extension and stores the text; it answers 503 without a
 * transcribing model and 422 when no speech was heard. Like the participants route, this route
 * answers with the message itself, not in an envelope.
 */
export async function sendVoiceMessage(
  client: ZephyrexClient,
  conversationId: string,
  recording: { audioBase64: string; filename: string },
  parentId: string | null,
): Promise<Message> {
  return MessageSchema.parse(
    await client.post(VOICE_ENDPOINT, {
      conversation_id: conversationId,
      audio_base64: recording.audioBase64,
      filename: recording.filename,
      ...(parentId === null ? {} : { parent_id: parentId }),
    }),
  );
}

/** Seats `userId` in a conversation (a no-op when they already are); they must be a user the requester can see. */
export async function addParticipant(client: ZephyrexClient, conversationId: string, userId: string): Promise<void> {
  await client.post(participantsPath(conversationId), { user_id: userId });
}

export interface ConversationActions {
  /** `update.save(conversation, changes)`: rename or redescribe it, guarded by it as loaded. */
  update: GuardedSave<Conversation>;
  /** `remove.save(conversation, {})`: delete it (its owner only), guarded by it as loaded. */
  remove: GuardedSave<Conversation>;
}

/**
 * The writes to a conversation. The conversations listed take each write through themselves; the
 * conversation shown is read again after a change.
 */
export function useConversationActions(id: string): ConversationActions {
  const client = useClient();
  const { mutate: refreshConversation } = useConversation(id);
  const update = useCallback(
    async (seen: Conversation, changes: Partial<Conversation>): Promise<void> => {
      await conversationRecords.update(client, seen, changes);
      await refreshConversation();
    },
    [client, refreshConversation],
  );
  const remove = useCallback(
    async (seen: Conversation): Promise<void> => {
      await conversationRecords.remove(client, seen);
    },
    [client],
  );
  return { update: useGuardedSave(update, ConversationSchema), remove: useGuardedSave(remove, ConversationSchema) };
}

export interface MessageActions {
  /** `update.save(message, { content })`: edit your own message, guarded by it as loaded. */
  update: GuardedSave<Message>;
  /** `remove.save(message, {})`: delete your own message, or any as the owner, guarded by it as loaded. */
  remove: GuardedSave<Message>;
}

/**
 * The writes to a conversation's messages. Their list is held mounted here (the page's own reads
 * share it) and takes each write through; it reads the authors with the rows, so it asks again.
 */
export function useMessageActions(conversationId: string): MessageActions {
  const client = useClient();
  useMessages(conversationId);
  const update = useCallback(
    async (seen: Message, changes: Partial<Message>): Promise<void> => {
      await messageRecords.update(client, seen, { content: changes.content });
    },
    [client],
  );
  const remove = useCallback(
    async (seen: Message): Promise<void> => {
      await messageRecords.remove(client, seen);
    },
    [client],
  );
  return { update: useGuardedSave(update, MessageSchema), remove: useGuardedSave(remove, MessageSchema) };
}

/**
 * Removing someone from a conversation, or leaving it from your own seat: `remove.save(seat, {})`.
 * The route names the conversation and the user, and is held to the seat's version.
 */
export function useParticipantActions(conversationId: string): { remove: GuardedSave<Participant> } {
  const client = useClient();
  const { mutate: refreshParticipants } = useParticipants(conversationId);
  const { mutate: refreshConversations } = useConversations();
  const remove = useCallback(
    async (seen: Participant): Promise<void> => {
      await client.delete(`${participantsPath(seen.conversation_id)}/${segment(seen.user_id)}`, seen);
      await Promise.all([refreshParticipants(), refreshConversations()]);
    },
    [client, refreshParticipants, refreshConversations],
  );
  return { remove: useGuardedSave(remove, ParticipantSchema) };
}

/**
 * Marks a conversation a favourite of the user's, or not, on their own seat in it, held to the seat
 * as it was read (qq #811).
 */
export async function setFavourite(client: ZephyrexClient, seat: Participant, favourite: boolean): Promise<void> {
  await client.put(`${PARTICIPANT_ENDPOINT}/${segment(seat.id)}`, { conversation_user: { favourite } }, seat);
}
