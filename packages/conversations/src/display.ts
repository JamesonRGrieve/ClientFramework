// SPDX-License-Identifier: AGPL-3.0-or-later
// How conversations name the people in them: by the user the server shows, an agent when a message
// has no author, and someone unnamed when the server won't show the viewer who they are.
import { type Person, personName } from 'zephyrex/pages/team';
import type { Conversation, Message, Participant } from './conversationsApi';

/** A person the server won't show the viewer (they share no team). */
export const UNSEEN = 'Someone outside your teams';
export const AGENT = 'Agent';
const UNTITLED = 'Untitled chat';

const nameOf = (user: Person | null | undefined): string => {
  const name = user === null || user === undefined ? '' : personName(user);
  return name === '' ? UNSEEN : name;
};

/** A name that only a loaded file gives, marked so no one takes it for an account's. */
const markedImported = (name: string): string => `${name} (imported)`;

/**
 * Who wrote a message: for one loaded from a file, the name the file gives, marked as imported
 * (never the account that loaded it); else its author, or the agent for a message with none.
 */
export const authorOf = (message: Pick<Message, 'user_id' | 'user' | 'imported_author'>): string =>
  (message.imported_author ?? '') !== ''
    ? markedImported(message.imported_author ?? '')
    : message.user_id === null || message.user_id === undefined
      ? AGENT
      : nameOf(message.user);

/** An author in a saved or shared conversation, marked when only a loaded file gives the name. */
export const fileAuthorName = (author: { name: string; imported?: boolean | undefined }): string =>
  author.imported === true ? markedImported(author.name) : author.name;

/** Who sits in a seat. */
export const seatName = (seat: Pick<Participant, 'user'>): string => nameOf(seat.user);

/** A conversation's title: a group chat's name, or for a direct conversation the others in it. */
export function conversationTitle(
  conversation: Pick<Conversation, 'name' | 'is_group_chat'>,
  seats: readonly Participant[],
  viewerId: string | undefined,
): string {
  const others = seats.filter(({ user_id: id }) => id !== viewerId).map(seatName);
  if (!conversation.is_group_chat && others.length > 0) {
    return others.join(', ');
  }
  return (conversation.name ?? '') === '' ? UNTITLED : (conversation.name ?? UNTITLED);
}

/** A conversation's title for a file name: lower case, each run of other characters a dash; `conversation` if none is left. */
export function titleSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return slug === '' ? 'conversation' : slug;
}
