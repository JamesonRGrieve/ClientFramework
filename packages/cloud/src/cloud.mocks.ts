// SPDX-License-Identifier: AGPL-3.0-or-later
// The /v1/cloud routes over a store, answered as the server answers them (BLL_Cloud and PRV_GoogleDrive at
// 332afc3c), for the tests and the stories: only google_drive is served; the top lists every readable file
// and folder, a folder lists what is in it, and a search matches names; folders come first, then the newest.
// A user who never linked Google is answered 409, one whose sign-in lacks the Drive scope 403.
import { http, HttpResponse, type RequestHandler } from 'msw';
import { CLOUD_ENDPOINT, type CloudFile, CloudFileSchema, GOOGLE_DRIVE, MAX_SEARCH_LENGTH } from './cloudApi';

const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
const HTTP_TOO_MANY = 429;
const HTTP_BAD_GATEWAY = 502;

export const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';
export const GOOGLE_DOC_MIME_TYPE = 'application/vnd.google-apps.document';
export const CAMPAIGN_FOLDER_ID = 'fld-campaign';
export const RECAP_ID = 'doc-recap';
export const PACKING_ID = 'txt-packing';
export const RECAP_CONTENT = '# Session 12\n\nThe party reached the harbour at dusk.';
export const PACKING_CONTENT = 'rope\nlantern\nmap';
export const NEVER_LINKED_DETAIL = 'Sign in with google to reach your Google Drive';
export const NO_SCOPE_DETAIL = 'Your sign-in does not allow reading your Google Drive; sign in again to allow it';
/** A Drive file id, as the provider checks it before asking Drive. */
const FILE_ID = /^[\w-]{1,200}$/;

/** A file as Drive holds it: its listing, the folders it is in, and its text (a folder has none). */
export type StoredFile = CloudFile & { parents: string[]; content?: string };

export interface CloudStore {
  files: StoredFile[];
  /** How the user's Google sign-in stands: linked, never linked (409), or without the Drive scope (403). */
  link: 'linked' | 'never' | 'no-scope';
  /** Drive's answer to every call while it fails: rate limiting (429) or down (502); null while it answers. */
  outage: typeof HTTP_TOO_MANY | typeof HTTP_BAD_GATEWAY | null;
}

const stored = (fields: Pick<StoredFile, 'path' | 'name'> & Partial<StoredFile>): StoredFile => ({
  mime_type: GOOGLE_DOC_MIME_TYPE,
  modified_at: '2026-11-20T10:00:00Z',
  size: null,
  starred: false,
  is_folder: false,
  parents: [],
  ...fields,
});

/** A Drive with one folder holding a document, and a text file at the top. */
export const cloudFixture = (): CloudStore => ({
  files: [
    stored({ path: CAMPAIGN_FOLDER_ID, name: 'Campaign notes', mime_type: FOLDER_MIME_TYPE, is_folder: true }),
    stored({ path: RECAP_ID, name: 'Session 12 recap', parents: [CAMPAIGN_FOLDER_ID], content: RECAP_CONTENT }),
    stored({
      path: PACKING_ID,
      name: 'Packing list.txt',
      mime_type: 'text/plain',
      modified_at: '2026-11-25T08:00:00Z',
      size: PACKING_CONTENT.length,
      content: PACKING_CONTENT,
    }),
  ],
  link: 'linked',
  outage: null,
});

/** The listing alone: what the routes answer, never the parents or the text. */
const listed = (file: StoredFile): CloudFile => CloudFileSchema.parse(file);

const refused = (status: number, detail: string): Response => HttpResponse.json({ detail }, { status });

/** The answer before Drive is asked: an unknown service, a sign-in that cannot reach Drive, or Drive failing. */
function gate(store: CloudStore, provider: string | readonly string[] | undefined): Response | null {
  if (provider !== GOOGLE_DRIVE) {
    return refused(HTTP_NOT_FOUND, `No file service named '${String(provider)}'`);
  }
  if (store.link === 'never') {
    return refused(HTTP_CONFLICT, NEVER_LINKED_DETAIL);
  }
  if (store.link === 'no-scope') {
    return refused(HTTP_FORBIDDEN, NO_SCOPE_DETAIL);
  }
  if (store.outage === HTTP_TOO_MANY) {
    // Retry-After 0 keeps the client's own retries of a 429 instant.
    return HttpResponse.json(
      { detail: 'Google Drive is rate limiting' },
      { status: HTTP_TOO_MANY, headers: { 'Retry-After': '0' } },
    );
  }
  if (store.outage === HTTP_BAD_GATEWAY) {
    return refused(HTTP_BAD_GATEWAY, 'Google Drive did not answer');
  }
  return null;
}

const byFolderThenNewest = (a: StoredFile, b: StoredFile): number =>
  Number(b.is_folder) - Number(a.is_folder) || (b.modified_at ?? '').localeCompare(a.modified_at ?? '');

/** The cloud routes over `store`. */
export function cloudHandlers(store: CloudStore): RequestHandler[] {
  return [
    http.get(`*${CLOUD_ENDPOINT}/:provider/files`, ({ request, params }) => {
      const query = new URL(request.url).searchParams;
      const search = query.get('search') ?? '';
      const folder = query.get('folder') ?? '';
      if (search.length > MAX_SEARCH_LENGTH) {
        return refused(HTTP_UNPROCESSABLE, `search may be at most ${String(MAX_SEARCH_LENGTH)} characters`);
      }
      const shut = gate(store, params.provider);
      if (shut !== null) {
        return shut;
      }
      if (folder !== '' && !FILE_ID.test(folder)) {
        return refused(HTTP_UNPROCESSABLE, `'${folder}' is not a Google Drive file id`);
      }
      const words = search.toLowerCase();
      const files = store.files
        .filter((file) => folder === '' || file.parents.includes(folder))
        .filter((file) => file.name.toLowerCase().includes(words))
        .toSorted(byFolderThenNewest)
        .map(listed);
      return HttpResponse.json({ files });
    }),
    http.get(`*${CLOUD_ENDPOINT}/:provider/file`, ({ request, params }) => {
      const shut = gate(store, params.provider);
      if (shut !== null) {
        return shut;
      }
      const path = new URL(request.url).searchParams.get('path') ?? '';
      if (!FILE_ID.test(path)) {
        return refused(HTTP_UNPROCESSABLE, `'${path}' is not a Google Drive file id`);
      }
      const file = store.files.find((candidate) => candidate.path === path);
      if (file === undefined) {
        // Drive's own 404 is no refusal the server names, so it answers as Drive failing.
        return refused(HTTP_BAD_GATEWAY, 'Google Drive did not answer');
      }
      if (file.content === undefined) {
        return refused(HTTP_UNPROCESSABLE, `'${file.name}' is not a Google Doc or a text file`);
      }
      return HttpResponse.json({ file: { ...listed(file), content: file.content } });
    }),
  ];
}
