// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import {
  ApiError,
  type GuardedSave,
  recordApi,
  useClient,
  useGuardedSave,
  useList,
  useProtectedKey,
  useTypedSWR,
  type ZephyrexClient,
} from 'zephyrex';
import { z } from 'zod';

export const BOOK_ENDPOINT = '/v1/book';
export const CHAPTER_ENDPOINT = '/v1/book_chapter';

const HTTP_NOT_FOUND = 404;

/** The server's limit on a book's or a chapter's title. */
export const MAX_TITLE_LENGTH = 300;

export const BOOK_STATUSES = ['draft', 'review', 'editing', 'finalized', 'published', 'archived'] as const;
export type BookStatus = (typeof BOOK_STATUSES)[number];

/** The formats a book downloads in, with the server's chapters in order. */
export const EXPORT_FORMATS = ['markdown', 'html', 'epub'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

const optionalText = z.string().nullable().optional();

export const BookSchema = z.object({
  id: z.string(),
  title: z.string(),
  author: optionalText,
  description: optionalText,
  genre: optionalText,
  /** A BCP 47 language tag; the server defaults it to "en". */
  language: z.string(),
  status: z.enum(BOOK_STATUSES),
  user_id: optionalText,
  team_id: optionalText,
  // The row's version, sent back verbatim as If-Match on every change.
  created_at: optionalText,
  updated_at: optionalText,
});
export type Book = z.infer<typeof BookSchema>;

export const ChapterSchema = z.object({
  id: z.string(),
  book_id: z.string(),
  title: z.string(),
  /** Markdown. */
  content: z.string(),
  /** The chapter's place in the book, from 1. */
  position: z.number().int(),
  /** Counted by the server from the content; never sent. */
  word_count: z.number().int(),
  created_at: optionalText,
  updated_at: optionalText,
});
export type Chapter = z.infer<typeof ChapterSchema>;

const BookEnvelopeSchema = z.object({ book: BookSchema });

/** What a new book is made from: a title, and the details the user filled in. */
export type NewBook = Pick<Book, 'title'> & Partial<Pick<Book, 'author' | 'description' | 'genre' | 'language'>>;

const bookRecords = recordApi<Book, NewBook>({ endpoint: BOOK_ENDPOINT, resource: 'book', schema: BookSchema });
const chapterRecords = recordApi<Chapter, Pick<Chapter, 'book_id' | 'title' | 'position'>>({
  endpoint: CHAPTER_ENDPOINT,
  resource: 'book_chapter',
  schema: ChapterSchema,
});
const bookPath = bookRecords.path;
const byPosition = (a: Chapter, b: Chapter): number => a.position - b.position;

/** Every book the signed-in user can see. */
export function useBooks(): SWRResponse<Book[], Error, undefined> {
  return useList(BOOK_ENDPOINT, 'books', BookSchema);
}

/** One book, or `null` when it doesn't exist or isn't the user's to see (the server answers 404 for both). */
export function useBook(bookId: string): SWRResponse<Book | null, Error, undefined> {
  const client = useClient();
  return useTypedSWR<Book | null>(useProtectedKey(bookPath(bookId)), async () => {
    try {
      return BookEnvelopeSchema.parse(await client.get(bookPath(bookId))).book;
    } catch (error) {
      if (error instanceof ApiError && error.status === HTTP_NOT_FOUND) {
        return null;
      }
      throw error;
    }
  });
}

/** A book's chapters, in order. */
export function useChapters(bookId: string): SWRResponse<Chapter[], Error, undefined> {
  return useList(CHAPTER_ENDPOINT, 'book_chapters', ChapterSchema, { params: { book_id: bookId }, sort: byPosition });
}

/** Creates a book; resolves to what the server stored. */
export async function createBook(client: ZephyrexClient, book: NewBook): Promise<Book> {
  return bookRecords.create(client, book);
}

/** Adds a chapter to `bookId` at `position`; resolves to what the server stored. */
export async function createChapter(
  client: ZephyrexClient,
  bookId: string,
  title: string,
  position: number,
): Promise<Chapter> {
  return chapterRecords.create(client, { book_id: bookId, title, position });
}

/** Where the browser downloads a book in `format`; the session cookie authenticates the link. */
export const exportUrl = (client: ZephyrexClient, bookId: string, format: ExportFormat): string =>
  client.url(`${bookPath(bookId)}/export`, { format });

export interface BookActions {
  /** `update.save(book, changes)`: change a book's details, guarded by it as loaded. */
  update: GuardedSave<Book>;
  /** `remove.save(book, {})`: delete a book, guarded by it as loaded. */
  remove: GuardedSave<Book>;
}

/**
 * The writes to a book. A mounted list of books takes each one through recordApi; the book itself
 * (read on its own, not as a list) is given the stored row.
 */
export function useBookActions(bookId: string): BookActions {
  const client = useClient();
  const { mutate: setBook } = useBook(bookId);
  const update = useCallback(
    async (seen: Book, changes: Partial<Book>): Promise<void> => {
      await setBook(await bookRecords.update(client, seen, changes), { revalidate: false });
    },
    [client, setBook],
  );
  const remove = useCallback(
    async (seen: Book): Promise<void> => {
      await bookRecords.remove(client, seen);
    },
    [client],
  );
  return { update: useGuardedSave(update, BookSchema), remove: useGuardedSave(remove, BookSchema) };
}

export interface ChapterActions {
  /** `update.save(chapter, changes)`: change a chapter, guarded by it as loaded. */
  update: GuardedSave<Chapter>;
  /** `remove.save(chapter, {})`: delete a chapter, guarded by it as loaded. */
  remove: GuardedSave<Chapter>;
}

/** The writes to a book's chapters; its mounted chapter lists take each one through recordApi. */
export function useChapterActions(): ChapterActions {
  const client = useClient();
  const update = useCallback(
    async (seen: Chapter, changes: Partial<Chapter>): Promise<void> => {
      await chapterRecords.update(client, seen, changes);
    },
    [client],
  );
  const remove = useCallback(
    async (seen: Chapter): Promise<void> => {
      await chapterRecords.remove(client, seen);
    },
    [client],
  );
  return { update: useGuardedSave(update, ChapterSchema), remove: useGuardedSave(remove, ChapterSchema) };
}
