// SPDX-License-Identifier: AGPL-3.0-or-later
// An in-memory conversations server for the package's tests and stories (never compiled into dist):
// the server's routes and access rules (the owner deletes and removes; a participant posts, edits
// their own and leaves), each change held to the row's version, and the user's teammates.
import { http, HttpResponse, type RequestHandler } from 'msw';
import { type Person, personName } from 'zephyrex/pages/team';
import { notFound, refuseStale, versionStamp } from 'zephyrex/testing/msw';
import { z } from 'zod';
import {
  type Conversation,
  CONVERSATION_ENDPOINT,
  ConversationSchema,
  DIRECT_ENDPOINT,
  type Message,
  MESSAGE_ENDPOINT,
  MessageSchema,
  type Participant,
  PARTICIPANT_ENDPOINT,
  VOICE_ENDPOINT,
} from './conversationsApi';
import { ARTIFACT_ENDPOINT, type Artifact } from './artifactsApi';
import { type ConversationFile, ConversationFileSchema, IMPORT_ENDPOINT } from './conversationFile';
import { type Reply, REPLYING_ENDPOINT, ReplySchema } from './replyingApi';
import { type Label, LABEL_ENDPOINT, LABEL_LINK_ENDPOINT, type LabelLink, labelName } from './tagsApi';
import { DEFAULT_SHARE_DAYS, isLive, type Share, SHARE_ENDPOINT, ShareSchema } from './shareApi';
import { type Feedback, FEEDBACK_ENDPOINT, FeedbackSchema } from './feedbackApi';

const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_UNPROCESSABLE = 422;

/** When the fixture's rows were recorded: their version until a test or story changes one. */
export const FIXTURE_VERSION = '2026-10-01T09:00:00.000001';

/** The signed-in user. */
export const ME: Person = { id: 'u-me', email: 'me@example.com', display_name: 'Grace', first_name: null, last_name: null };
/** Teammates of the user: people they can see, message and add. */
export const ADA: Person = {
  id: 'u-ada',
  email: 'ada@example.com',
  display_name: null,
  first_name: 'Ada',
  last_name: 'Lovelace',
};
export const CHARLES: Person = {
  id: 'u-charles',
  email: 'charles@example.com',
  display_name: 'Babbage',
  first_name: null,
  last_name: null,
};
/** Someone in a conversation the user is in, but in no team of theirs: the server won't show who they are. */
export const STRANGER_ID = 'u-stranger';

const TEAM_ID = 'team-1';

/** The fixture's conversations. */
export const PLANS_ID = 'plans';
export const DIRECT_ID = 'dm-charles';
export const ELSEWHERE_ID = 'elsewhere';

/** `rows`, each created a minute after the one before it: the order they were made in. */
const inOrder = <T extends { created_at?: string | null | undefined }>(rows: readonly T[]): T[] =>
  rows.map((row, index) => ({ ...row, created_at: `2026-10-01T09:${String(index + 1).padStart(2, '0')}:00.000001` }));

const conversation = (id: string, name: string, owner: string, groupChat: boolean): Conversation => ({
  id,
  name,
  description: null,
  is_group_chat: groupChat,
  user_id: owner,
  team_id: null,
  created_at: FIXTURE_VERSION,
  updated_at: null,
});

const seat = (conversationId: string, userId: string): Participant => ({
  id: `${conversationId}:${userId}`,
  conversation_id: conversationId,
  user_id: userId,
  created_at: FIXTURE_VERSION,
  updated_at: null,
});

const message = (id: string, conversationId: string, userId: string | null, content: string): Message => ({
  id,
  conversation_id: conversationId,
  parent_id: null,
  content,
  user_id: userId,
  edited_at: null,
  created_at: FIXTURE_VERSION,
  updated_at: null,
});

export interface ConversationStore {
  conversations: Conversation[];
  participants: Participant[];
  messages: Message[];
  feedbacks: Feedback[];
  artifacts: Artifact[];
  /** Share links, each with the token a reader opens it by (the server keeps only its digest). */
  shares: (Share & { token: string })[];
  /** Replies agents are writing, by conversation. */
  replying: (Reply & { conversation_id: string })[];
  /** The user's labels, and their links to conversations. */
  labels: Label[];
  labelLinks: LabelLink[];
}

/** A store with nothing in it. */
export const emptyStore = (): ConversationStore => ({
  conversations: [],
  participants: [],
  messages: [],
  feedbacks: [],
  artifacts: [],
  shares: [],
  replying: [],
  labels: [],
  labelLinks: [],
});

const artifact = (id: string, name: string, extra: Partial<Artifact>): Artifact => ({
  id,
  name,
  conversation_id: PLANS_ID,
  message_id: null,
  user_id: null,
  relative_path: `files/${name}`,
  hosted_path: `/files/${name}`,
  content: null,
  encrypted: false,
  file_size: null,
  mime_type: null,
  created_at: FIXTURE_VERSION,
  updated_at: null,
  ...extra,
});

/**
 * The user's group chat with Ada and someone they can't see (with a reply, an agent's message the
 * user rated helpful, and two files), a direct conversation Charles opened with them, and a chat of
 * Charles's they aren't in.
 */
export function conversationsFixture(): ConversationStore {
  return {
    conversations: inOrder([
      conversation(PLANS_ID, 'Engine plans', ME.id, true),
      conversation(DIRECT_ID, 'Direct Message', CHARLES.id, false),
      conversation(ELSEWHERE_ID, 'Not ours', CHARLES.id, true),
    ]),
    participants: [
      seat(PLANS_ID, ME.id),
      seat(PLANS_ID, ADA.id),
      seat(PLANS_ID, STRANGER_ID),
      seat(DIRECT_ID, CHARLES.id),
      seat(DIRECT_ID, ME.id),
      seat(ELSEWHERE_ID, CHARLES.id),
    ],
    messages: inOrder([
      message('m1', PLANS_ID, ADA.id, 'The cards are punched.'),
      { ...message('m2', PLANS_ID, ME.id, 'Then we run it.'), parent_id: 'm1' },
      message('m3', PLANS_ID, null, 'Summary: the engine runs tomorrow.'),
      message('m4', PLANS_ID, STRANGER_ID, 'Count me in.'),
      message('m5', DIRECT_ID, CHARLES.id, 'Lunch?'),
    ]),
    feedbacks: [
      {
        id: 'f1',
        message_id: 'm3',
        user_id: ME.id,
        content: '',
        positive: true,
        created_at: FIXTURE_VERSION,
        updated_at: null,
      },
    ],
    artifacts: [
      artifact('a1', 'schedule.md', {
        message_id: 'm3',
        content: '# Tomorrow\nRun the engine at nine.',
        file_size: 34,
        mime_type: 'text/markdown',
      }),
      artifact('a2', 'keys.bin', { encrypted: true, file_size: 2048, mime_type: 'application/octet-stream' }),
      artifact('a3', 'menu.txt', { conversation_id: DIRECT_ID, content: 'Soup.', mime_type: 'text/plain' }),
    ],
    shares: [],
    replying: [],
    labels: [],
    labelLinks: [],
  };
}

/** The user `userId`, when the signed-in user can see them (they share a team); a stranger is null. */
const visible = (userId: string): Person | null => [ME, ADA, CHARLES].find(({ id }) => id === userId) ?? null;

const ConversationBodySchema = z.object({ conversation: ConversationSchema.omit({ id: true }).partial() });
const MessageBodySchema = z.object({ message: MessageSchema.omit({ id: true }).partial() });
const ShareBodySchema = z.object({ conversation_id: z.string(), expires_at: z.string().nullable().optional() });
const DAY_MS = 86_400_000;
const LabelBodySchema = z.object({ label: z.object({ name: z.string() }) });
const SeatBodySchema = z.object({ conversation_user: z.object({ favourite: z.boolean() }) });
const FeedbackBodySchema = z.object({ feedback: FeedbackSchema.omit({ id: true }).partial() });
const VoiceBodySchema = z.object({
  conversation_id: z.string(),
  audio_base64: z.string(),
  filename: z.string().default('audio.webm'),
  parent_id: z.string().nullable().optional(),
});

/** What the mock "transcribes" a recording to: its file name, so a test can see which one was sent. */
export const transcriptOf = (filename: string): string => `(spoken words from ${filename})`;
const ParticipantBodySchema = z.object({ user_id: z.string() });
const DirectBodySchema = z.object({ other_user_id: z.string(), initial_message: z.string().nullable().optional() });

/** The fields a partial body actually sets, without the ones it leaves undefined. */
const defined = (fields: object): Record<string, unknown> =>
  Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));

const refuse = (status: number, detail: string): Response => HttpResponse.json({ detail }, { status });

/**
 * The conversation routes over `store`, as the signed-in user sees them, each change held to the
 * row's version as the server does; with the user, their team and its members.
 */
export function conversationHandlers(store: ConversationStore = conversationsFixture()): RequestHandler[] {
  let created = 0;
  const nextId = (prefix: string): string => `${prefix}-${String(++created)}`;
  const seated = (conversationId: string, userId: string = ME.id): boolean =>
    store.participants.some((row) => row.conversation_id === conversationId && row.user_id === userId);
  const mine = (id: string | readonly string[] | undefined): Conversation | undefined =>
    store.conversations.find((row) => row.id === id && seated(row.id));
  const withUser = <T extends { user_id?: string | null | undefined }>(row: T): T & { user: Person | null } => ({
    ...row,
    user: row.user_id === null || row.user_id === undefined ? null : visible(row.user_id),
  });
  const seatIn = (conversationId: string, userId: string): Participant => {
    const existing = store.participants.find((row) => row.conversation_id === conversationId && row.user_id === userId);
    if (existing !== undefined) {
      return existing;
    }
    const added = { ...seat(conversationId, userId), created_at: versionStamp() };
    store.participants.push(added);
    return added;
  };
  /** Whether the user may see message `id` (they are in its conversation): feedback follows the message. */
  const readableMessage = (id: string): boolean =>
    store.messages.some((row) => row.id === id && seated(row.conversation_id));
  /** Feedback `id`, when it is the user's: only its author changes or withdraws it. */
  const ownFeedback = (id: string | readonly string[] | undefined): Feedback | undefined =>
    store.feedbacks.find((row) => row.id === id && row.user_id === ME.id);
  const post = (conversationId: string, content: string, parentId: string | null): Message => {
    const row = {
      ...message(nextId('message'), conversationId, ME.id, content),
      parent_id: parentId,
      created_at: versionStamp(),
    };
    store.messages.push(row);
    return row;
  };

  /** The conversation as the server saves it to a file, or as a share link shows it. */
  const fileOf = (found: Conversation): ConversationFile => {
    const rows = store.messages.filter((row) => row.conversation_id === found.id);
    // As the server: a loaded message's author is the name its file gave, marked imported.
    const loadedName = (row: Message): string => row.imported_author ?? '';
    const authorRef = (row: Message): string =>
      loadedName(row) === '' ? (row.user_id ?? 'agent') : `imported:${loadedName(row)}`;
    const authors = [...new Map(rows.map((row) => [authorRef(row), row])).entries()].map(([ref, row]) => {
      if (loadedName(row) !== '') {
        return { ref, kind: 'user' as const, name: loadedName(row), imported: true };
      }
      const person = visible(ref);
      return ref === 'agent'
        ? { ref, kind: 'agent' as const, name: 'Agent', imported: false }
        : { ref, kind: 'user' as const, name: person === null ? 'Someone' : personName(person), imported: false };
    });
    const file: ConversationFile = {
      format: 'zephyrex.conversation',
      version: 1,
      exported_at: versionStamp(),
      conversation: {
        name: found.name ?? null,
        description: found.description ?? null,
        is_group_chat: found.is_group_chat,
        created_at: found.created_at ?? null,
      },
      authors,
      messages: rows.map((row) => ({
        ref: row.id,
        author: authorRef(row),
        parent: row.parent_id ?? null,
        content: row.content,
        written_at: row.created_at ?? null,
        edited_at: row.edited_at ?? null,
      })),
    };
    return file;
  };

  return [
    http.get('*/v1/user', () => HttpResponse.json({ user: { ...ME, email: ME.email ?? '' } })),
    http.get('*/v1/team', () => HttpResponse.json({ teams: [{ id: TEAM_ID, name: 'Engine team' }] })),
    http.get(`*/v1/team/${TEAM_ID}/user`, () =>
      HttpResponse.json({
        user_teams: [ME, ADA, CHARLES].map((person) => ({
          id: `${TEAM_ID}:${person.id}`,
          user_id: person.id,
          team_id: TEAM_ID,
          role_id: 'r-user',
          user: person,
          role: { id: 'r-user', name: 'user' },
        })),
      }),
    ),

    // Labels: the user's own; a conversation is tagged only if the user can read it.
    http.get(`*${LABEL_ENDPOINT}`, () => HttpResponse.json({ labels: store.labels })),
    http.post(`*${LABEL_ENDPOINT}`, async ({ request }) => {
      const { name } = LabelBodySchema.parse(await request.json()).label;
      const made: Label = {
        id: `label-${String(store.labels.length + 1)}`,
        name: labelName(name),
        created_at: versionStamp(),
      };
      store.labels.push(made);
      return HttpResponse.json({ label: made });
    }),
    http.post(`*${LABEL_ENDPOINT}/:labelId/attach/conversation/:id`, ({ params: { labelId, id } }) => {
      const found = mine(id);
      const label = store.labels.find((row) => row.id === labelId);
      if (found === undefined || label === undefined) {
        return notFound();
      }
      const existing = store.labelLinks.find((row) => row.label_id === label.id && row.target_id === found.id);
      const link = existing ?? {
        id: `link-${String(store.labelLinks.length + 1)}`,
        label_id: label.id,
        target_type: 'conversation',
        target_id: found.id,
        agent_id: null,
        created_at: versionStamp(),
      };
      if (existing === undefined) {
        store.labelLinks.push(link);
      }
      return HttpResponse.json({ label_id: label.id, target_type: 'conversation', target_id: found.id, link_id: link.id });
    }),
    http.delete(`*${LABEL_ENDPOINT}/:labelId/attach/conversation/:id`, ({ params: { labelId, id }, request }) => {
      const current = store.labelLinks.find((row) => row.label_id === labelId && row.target_id === id);
      if (current === undefined) {
        return notFound();
      }
      const refused = refuseStale(request, current);
      if (refused !== null) {
        return refused;
      }
      store.labelLinks = store.labelLinks.filter((row) => row.id !== current.id);
      return HttpResponse.json({ label_id: labelId, target_type: 'conversation', target_id: id, detached: true });
    }),
    http.get(`*${LABEL_LINK_ENDPOINT}`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      return HttpResponse.json({
        label_links: store.labelLinks.filter(
          (row) => row.target_type === query.get('target_type') && row.target_id === query.get('target_id'),
        ),
      });
    }),
    http.get(`*${REPLYING_ENDPOINT}/:id`, ({ params: { id } }) => {
      const found = mine(id);
      if (found === undefined) {
        return notFound();
      }
      return HttpResponse.json({
        replying: store.replying.filter((row) => row.conversation_id === found.id).map((row) => ReplySchema.parse(row)),
      });
    }),
    // Share links: before the conversation's own `/:id` routes, which would take `/share` for an id.
    http.post(`*${SHARE_ENDPOINT}/new`, async ({ request }) => {
      const body = ShareBodySchema.parse(await request.json());
      const found = mine(body.conversation_id);
      if (found === undefined) {
        return notFound();
      }
      if (found.user_id !== ME.id) {
        return refuse(HTTP_FORBIDDEN, 'Only the owner shares a conversation');
      }
      const ends =
        body.expires_at === undefined ? new Date(Date.now() + DEFAULT_SHARE_DAYS * DAY_MS).toISOString() : body.expires_at;
      if (ends !== null && Date.parse(ends) <= Date.now()) {
        return refuse(HTTP_UNPROCESSABLE, 'This time has passed');
      }
      const share = {
        id: nextId('share'),
        conversation_id: found.id,
        expires_at: ends,
        created_at: versionStamp(),
        updated_at: null,
        token: nextId('token'),
      };
      store.shares.push(share);
      // The made share's answer: the only one with its token.
      return HttpResponse.json(
        { id: share.id, conversation_id: share.conversation_id, expires_at: share.expires_at, token: share.token },
        { status: HTTP_CREATED },
      );
    }),
    http.post(`*${SHARE_ENDPOINT}/open`, async ({ request }) => {
      const { token } = z.object({ token: z.string() }).parse(await request.json());
      const share = store.shares.find((row) => row.token === token && isLive(row));
      const found = store.conversations.find(({ id }) => id === share?.conversation_id);
      if (share === undefined || found === undefined) {
        return refuse(HTTP_NOT_FOUND, 'Nothing is shared here');
      }
      return HttpResponse.json(fileOf(found));
    }),
    http.get(`*${SHARE_ENDPOINT}/in/:id`, ({ params: { id } }) => {
      const found = mine(id);
      if (found === undefined) {
        return notFound();
      }
      const live = store.shares.filter((row) => row.conversation_id === found.id && isLive(row));
      // Since the oldest live link.
      const since = live
        .map(({ created_at: made }) => made ?? '')
        .sort((a, b) => a.localeCompare(b))
        .at(0);
      return HttpResponse.json({ shared_since: since ?? null });
    }),
    http.get(`*${SHARE_ENDPOINT}`, ({ request }) => {
      const conversationId = new URL(request.url).searchParams.get('conversation_id');
      const own = new Set(store.conversations.filter((row) => row.user_id === ME.id).map(({ id }) => id));
      return HttpResponse.json({
        conversation_shares: store.shares
          .filter(
            (row) => own.has(row.conversation_id) && (conversationId === null || row.conversation_id === conversationId),
          )
          // Listed without its token, which only the made share's answer gives.
          .map((row) => ShareSchema.parse(row)),
      });
    }),
    http.delete(`*${SHARE_ENDPOINT}/:id`, ({ params: { id }, request }) => {
      const own = new Set(store.conversations.filter((row) => row.user_id === ME.id).map((row) => row.id));
      const current = store.shares.find((row) => row.id === id && own.has(row.conversation_id));
      if (current === undefined) {
        return notFound();
      }
      const refused = refuseStale(request, current);
      if (refused !== null) {
        return refused;
      }
      store.shares = store.shares.filter((row) => row.id !== current.id);
      return new HttpResponse(null, { status: HTTP_NO_CONTENT });
    }),
    // A favourite is the seat holder's own: anyone else, the owner included, is refused (403).
    http.put(`*${PARTICIPANT_ENDPOINT}/:id`, async ({ params: { id }, request }) => {
      const current = store.participants.find((row) => row.id === id);
      if (current === undefined) {
        return notFound();
      }
      if (current.user_id !== ME.id) {
        return refuse(HTTP_FORBIDDEN, 'Only the participant marks their own favourite');
      }
      const refused = refuseStale(request, current);
      if (refused !== null) {
        return refused;
      }
      const { favourite } = SeatBodySchema.parse(await request.json()).conversation_user;
      const updated = { ...current, favourite, updated_at: versionStamp() };
      store.participants = store.participants.map((row) => (row.id === current.id ? updated : row));
      return HttpResponse.json({ conversation_user: withUser(updated) });
    }),
    http.get(`*${PARTICIPANT_ENDPOINT}`, ({ request }) => {
      const conversationId = new URL(request.url).searchParams.get('conversation_id');
      return HttpResponse.json({
        conversation_users: store.participants
          .filter(
            (row) => seated(row.conversation_id) && (conversationId === null || row.conversation_id === conversationId),
          )
          .map(withUser),
      });
    }),
    http.post(`*${DIRECT_ENDPOINT}`, async ({ request }) => {
      const { other_user_id: other, initial_message: first } = DirectBodySchema.parse(await request.json());
      if (other === ME.id) {
        return refuse(HTTP_BAD_REQUEST, 'A direct message needs another user');
      }
      if (visible(other) === null) {
        return refuse(HTTP_NOT_FOUND, 'User not found');
      }
      let found = store.conversations.find(
        (row) =>
          !row.is_group_chat &&
          new Set(
            store.participants.filter((seatRow) => seatRow.conversation_id === row.id).map(({ user_id: id }) => id),
          ).symmetricDifference(new Set([ME.id, other])).size === 0,
      );
      if (found === undefined) {
        found = { ...conversation(nextId('conversation'), 'Direct Message', ME.id, false), created_at: versionStamp() };
        store.conversations.push(found);
        seatIn(found.id, ME.id);
        seatIn(found.id, other);
      }
      const posted = first === null || first === undefined || first === '' ? null : post(found.id, first, null);
      return HttpResponse.json({ conversation: found, message: posted });
    }),
    // Saving a conversation as a file and loading one: the server's zephyrex.conversation format.
    http.get(`*${CONVERSATION_ENDPOINT}/:id/export`, ({ params: { id } }) => {
      const found = mine(id);
      if (found === undefined) {
        return notFound();
      }
      return HttpResponse.json(fileOf(found));
    }),
    http.post(`*${IMPORT_ENDPOINT}`, async ({ request }) => {
      const parsed = ConversationFileSchema.safeParse(await request.json());
      if (!parsed.success) {
        return refuse(HTTP_UNPROCESSABLE, 'Not a conversation file');
      }
      const file = parsed.data;
      const loaded = {
        ...conversation(nextId('conversation'), file.conversation.name ?? '', ME.id, file.conversation.is_group_chat),
        description: file.conversation.description ?? null,
        created_at: versionStamp(),
      };
      store.conversations.push(loaded);
      seatIn(loaded.id, ME.id);
      const names = new Map(file.authors.map(({ ref, name }) => [ref, name]));
      const ids = new Map<string, string>();
      file.messages.forEach((entry) => {
        const id = nextId('message');
        ids.set(entry.ref, id);
        store.messages.push({
          ...message(id, loaded.id, ME.id, entry.content),
          parent_id: entry.parent === null ? null : (ids.get(entry.parent) ?? null),
          imported_author: names.get(entry.author) ?? 'Someone',
          written_at: entry.written_at ?? null,
          created_at: versionStamp(),
        });
      });
      return HttpResponse.json(loaded, { status: HTTP_CREATED });
    }),
    http.get(`*${CONVERSATION_ENDPOINT}`, () =>
      HttpResponse.json({ conversations: store.conversations.filter((row) => seated(row.id)) }),
    ),
    http.get(`*${CONVERSATION_ENDPOINT}/:id`, ({ params: { id } }) => {
      const found = mine(id);
      return found === undefined ? notFound() : HttpResponse.json({ conversation: found });
    }),
    http.post(`*${CONVERSATION_ENDPOINT}`, async ({ request }) => {
      const { conversation: fields } = ConversationBodySchema.parse(await request.json());
      const row = ConversationSchema.parse({
        ...conversation(nextId('conversation'), '', ME.id, false),
        ...defined(fields),
        user_id: ME.id,
        created_at: versionStamp(),
      });
      store.conversations.push(row);
      seatIn(row.id, ME.id);
      return HttpResponse.json({ conversation: row }, { status: HTTP_CREATED });
    }),
    http.put(`*${CONVERSATION_ENDPOINT}/:id`, async ({ params: { id }, request }) => {
      const current = mine(id);
      if (current === undefined) {
        return notFound();
      }
      const refused = refuseStale(request, current);
      if (refused !== null) {
        return refused;
      }
      const { conversation: fields } = ConversationBodySchema.parse(await request.json());
      const updated = ConversationSchema.parse({ ...current, ...defined(fields), updated_at: versionStamp() });
      store.conversations = store.conversations.map((row) => (row.id === current.id ? updated : row));
      return HttpResponse.json({ conversation: updated });
    }),
    http.delete(`*${CONVERSATION_ENDPOINT}/:id`, ({ params: { id }, request }) => {
      const current = mine(id);
      if (current === undefined) {
        return notFound();
      }
      const refused = refuseStale(request, current);
      if (refused !== null) {
        return refused;
      }
      if (current.user_id !== ME.id) {
        return refuse(HTTP_FORBIDDEN, 'Only the owner deletes a conversation');
      }
      store.conversations = store.conversations.filter((row) => row.id !== current.id);
      store.participants = store.participants.filter((row) => row.conversation_id !== current.id);
      store.messages = store.messages.filter((row) => row.conversation_id !== current.id);
      return new HttpResponse(null, { status: HTTP_NO_CONTENT });
    }),
    // A conversation's own participants, as its nested route reads them: none for someone not in it.
    http.get(`*${CONVERSATION_ENDPOINT}/:id/participants`, ({ params: { id } }) =>
      HttpResponse.json({
        conversation_users: store.participants
          .filter((row) => row.conversation_id === id && seated(row.conversation_id))
          .map(withUser),
      }),
    ),
    http.post(`*${CONVERSATION_ENDPOINT}/:id/participants`, async ({ params: { id }, request }) => {
      const current = mine(id);
      const { user_id: userId } = ParticipantBodySchema.parse(await request.json());
      if (current === undefined || visible(userId) === null) {
        return notFound();
      }
      return HttpResponse.json(seatIn(current.id, userId));
    }),
    http.delete(`*${CONVERSATION_ENDPOINT}/:id/participants/:userId`, ({ params: { id, userId }, request }) => {
      const current = mine(id);
      const membership = store.participants.find((row) => row.conversation_id === id && row.user_id === userId);
      if (current === undefined || membership === undefined) {
        return notFound();
      }
      const refused = refuseStale(request, membership);
      if (refused !== null) {
        return refused;
      }
      if (current.user_id !== ME.id && userId !== ME.id) {
        return refuse(HTTP_FORBIDDEN, 'Only the owner removes others from a conversation');
      }
      if (userId === current.user_id) {
        return refuse(HTTP_BAD_REQUEST, 'The owner cannot leave their conversation');
      }
      store.participants = store.participants.filter((row) => row !== membership);
      return HttpResponse.json({ conversation_id: id, user_id: userId });
    }),

    http.get(`*${MESSAGE_ENDPOINT}`, ({ request }) => {
      const conversationId = new URL(request.url).searchParams.get('conversation_id');
      return HttpResponse.json({
        messages: store.messages
          .filter(
            (row) => seated(row.conversation_id) && (conversationId === null || row.conversation_id === conversationId),
          )
          .map(withUser),
      });
    }),
    http.post(`*${MESSAGE_ENDPOINT}`, async ({ request }) => {
      const { message: fields } = MessageBodySchema.parse(await request.json());
      if (mine(fields.conversation_id) === undefined) {
        return notFound();
      }
      const row = post(fields.conversation_id ?? '', fields.content ?? '', fields.parent_id ?? null);
      return HttpResponse.json({ message: row }, { status: HTTP_CREATED });
    }),
    http.post(`*${VOICE_ENDPOINT}`, async ({ request }) => {
      const recording = VoiceBodySchema.parse(await request.json());
      if (mine(recording.conversation_id) === undefined) {
        return notFound();
      }
      if (atob(recording.audio_base64) === '') {
        return refuse(HTTP_UNPROCESSABLE, 'No speech was heard');
      }
      return HttpResponse.json(
        post(recording.conversation_id, transcriptOf(recording.filename), recording.parent_id ?? null),
      );
    }),
    http.put(`*${MESSAGE_ENDPOINT}/:id`, async ({ params: { id }, request }) => {
      const current = store.messages.find((row) => row.id === id && seated(row.conversation_id));
      if (current === undefined) {
        return notFound();
      }
      const refused = refuseStale(request, current);
      if (refused !== null) {
        return refused;
      }
      if (current.user_id !== ME.id) {
        return refuse(HTTP_FORBIDDEN, 'Only the author edits a message');
      }
      const { message: fields } = MessageBodySchema.parse(await request.json());
      const stamp = versionStamp();
      const updated = { ...current, content: fields.content ?? current.content, edited_at: stamp, updated_at: stamp };
      store.messages = store.messages.map((row) => (row.id === current.id ? updated : row));
      return HttpResponse.json({ message: updated });
    }),
    http.delete(`*${MESSAGE_ENDPOINT}/:id`, ({ params: { id }, request }) => {
      const current = store.messages.find((row) => row.id === id && seated(row.conversation_id));
      if (current === undefined) {
        return notFound();
      }
      const refused = refuseStale(request, current);
      if (refused !== null) {
        return refused;
      }
      if (current.user_id !== ME.id && mine(current.conversation_id)?.user_id !== ME.id) {
        return refuse(HTTP_FORBIDDEN, "Only the author or the conversation's owner deletes a message");
      }
      store.messages = store.messages.filter((row) => row.id !== current.id);
      return new HttpResponse(null, { status: HTTP_NO_CONTENT });
    }),

    http.get(`*${FEEDBACK_ENDPOINT}`, ({ request }) => {
      const author = new URL(request.url).searchParams.get('user_id');
      return HttpResponse.json({
        feedbacks: store.feedbacks.filter(
          (row) => readableMessage(row.message_id) && (author === null || row.user_id === author),
        ),
      });
    }),
    http.post(`*${FEEDBACK_ENDPOINT}`, async ({ request }) => {
      const { feedback: fields } = FeedbackBodySchema.parse(await request.json());
      if (!readableMessage(fields.message_id ?? '')) {
        return notFound();
      }
      const row = FeedbackSchema.parse({
        content: '',
        ...defined(fields),
        id: nextId('feedback'),
        user_id: ME.id,
        created_at: versionStamp(),
      });
      store.feedbacks.push(row);
      return HttpResponse.json({ feedback: row }, { status: HTTP_CREATED });
    }),
    http.put(`*${FEEDBACK_ENDPOINT}/:id`, async ({ params: { id }, request }) => {
      const current = ownFeedback(id);
      if (current === undefined) {
        return notFound();
      }
      const refused = refuseStale(request, current);
      if (refused !== null) {
        return refused;
      }
      const { feedback: fields } = FeedbackBodySchema.parse(await request.json());
      const updated = FeedbackSchema.parse({ ...current, ...defined(fields), updated_at: versionStamp() });
      store.feedbacks = store.feedbacks.map((row) => (row.id === current.id ? updated : row));
      return HttpResponse.json({ feedback: updated });
    }),
    http.delete(`*${FEEDBACK_ENDPOINT}/:id`, ({ params: { id }, request }) => {
      const current = ownFeedback(id);
      if (current === undefined) {
        return notFound();
      }
      const refused = refuseStale(request, current);
      if (refused !== null) {
        return refused;
      }
      store.feedbacks = store.feedbacks.filter((row) => row.id !== current.id);
      return new HttpResponse(null, { status: HTTP_NO_CONTENT });
    }),

    http.get(`*${ARTIFACT_ENDPOINT}`, ({ request }) => {
      const conversationId = new URL(request.url).searchParams.get('conversation_id');
      return HttpResponse.json({
        artifacts: store.artifacts.filter(
          (row) =>
            row.conversation_id !== null &&
            row.conversation_id !== undefined &&
            seated(row.conversation_id) &&
            (conversationId === null || row.conversation_id === conversationId),
        ),
      });
    }),
  ];
}

/** A conversation saved from another app: two authors, the second replying to the first. */
export const SAVED_CONVERSATION: ConversationFile = {
  format: 'zephyrex.conversation',
  version: 1,
  exported_at: '2026-12-29T10:00:00',
  conversation: { name: 'Old plans', description: null, is_group_chat: true, created_at: '2025-02-01T09:00:00' },
  authors: [
    { ref: 'a1', kind: 'user', name: 'Ada Lovelace' },
    { ref: 'a2', kind: 'agent', name: 'Helper' },
  ],
  messages: [
    {
      ref: 'm1',
      author: 'a1',
      parent: null,
      content: 'Punch the cards.',
      written_at: '2025-02-01T09:05:00',
      edited_at: null,
    },
    { ref: 'm2', author: 'a2', parent: 'm1', content: 'Done.', written_at: '2025-02-01T09:06:00', edited_at: null },
  ],
};
