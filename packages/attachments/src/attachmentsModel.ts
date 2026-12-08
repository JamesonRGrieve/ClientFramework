// SPDX-License-Identifier: AGPL-3.0-or-later
// What the server's attachments extension holds and accepts (server-framework
// extensions/attachments/BLL_Attachments.py): an asset is an uploaded file; an attachment ties one to
// a record by type, id and role.
import { z } from 'zod';

export const ASSET_ENDPOINT = '/v1/asset';
export const ATTACHMENT_ENDPOINT = '/v1/attachment';

/** The largest file the server accepts: a picture or a short document. */
export const MAX_ASSET_BYTES = 10_485_760; // 10 MiB
/** The longest file name it keeps. */
export const MAX_ASSET_NAME = 200;
/** What it accepts: pictures and PDFs. */
export const ASSET_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf'];
/** A role is a short snake_case name: primary_image, header_image, gallery, document… */
export const ROLE_PATTERN = /^[a-z][a-z\d_]{0,39}$/;
/** The role a record's gallery of pictures and documents takes. */
export const GALLERY = 'gallery';
/** The role a record's own picture takes. */
export const PRIMARY_IMAGE = 'primary_image';

const BYTES_PER_MB = 1_048_576;
const BYTES_PER_KB = 1024;

export const AssetSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  content_type: z.string(),
  size: z.number(),
  sha256: z.string(),
  created_at: z.string().nullish(),
  updated_at: z.string().nullish(),
});
export type Asset = z.infer<typeof AssetSchema>;

/** What a record's viewer may know of an attached file (GET /v1/attachment/of, server 939c2c40). */
export const AssetSummarySchema = z.looseObject({ name: z.string(), content_type: z.string(), size: z.number() });
export type AssetSummary = z.infer<typeof AssetSummarySchema>;

export const AttachmentSchema = z.looseObject({
  id: z.string(),
  asset_id: z.string(),
  target_entity_type: z.string(),
  target_entity_id: z.string(),
  role: z.string(),
  created_at: z.string().nullish(),
  updated_at: z.string().nullish(),
  created_by_user_id: z.string().nullish(),
  /** The file's name, type and size, as the record's attachment list gives them (absent on a create's answer). */
  asset: AssetSummarySchema.optional(),
});
export type Attachment = z.infer<typeof AttachmentSchema>;

/** A record by the server's name for its type (`location` for LocationModel) and its id. */
export interface RecordRef {
  type: string;
  id: string;
}

/** Where a file's bytes are read: its uploader, or anyone who can view a record it is attached to. */
export const assetContentPath = (assetId: string): string => `${ASSET_ENDPOINT}/${encodeURIComponent(assetId)}/content`;

/** Whether a file of this media type shows as a picture. */
export const isPicture = (contentType: string): boolean => contentType.startsWith('image/');

/** Why the server would refuse `file`, in its words; null when it would take it. */
export function uploadProblem(file: File): string | null {
  if (!ASSET_TYPES.includes(file.type)) {
    return 'Upload a picture or a PDF';
  }
  if (file.size === 0) {
    return 'The file is empty';
  }
  if (file.size > MAX_ASSET_BYTES) {
    return `A file may be at most ${MAX_ASSET_BYTES / BYTES_PER_MB} MB`;
  }
  return null;
}

const BYTES_PER_GB = 1_073_741_824;
const HTTP_PAYLOAD_TOO_LARGE = 413;
const HTTP_UNSUPPORTED_MEDIA_TYPE = 415;
/** Sizes are said to one decimal place. */
const TENTHS = 10;

/** A number of bytes in the words people use: "512 MB", "1.5 GB". */
export function sizeInWords(bytes: number): string {
  const [amount, unit] = bytes >= BYTES_PER_GB ? [bytes / BYTES_PER_GB, 'GB'] : [bytes / BYTES_PER_MB, 'MB'];
  return `${String(Math.round(amount * TENTHS) / TENTHS)} ${unit}`;
}

/**
 * Why an upload failed, in plain words. The server answers 415 when a file's bytes are not the type
 * it claims, and 413 when it is too big or the user's files would pass their quota (which the server
 * sets, so its size is read from the answer, never assumed); anything else keeps its own message.
 */
export function uploadFailure(error: Error | undefined, fallback = 'The file could not be saved'): string {
  if (error === undefined) {
    return fallback;
  }
  const status = 'status' in error && typeof error.status === 'number' ? error.status : null;
  if (status === HTTP_UNSUPPORTED_MEDIA_TYPE) {
    return 'The file is not what its type says (was it renamed?)';
  }
  if (status === HTTP_PAYLOAD_TOO_LARGE) {
    const quota = /at most (\d+) bytes together/.exec(error.message)?.[1];
    if (quota !== undefined) {
      return `Your files may hold at most ${sizeInWords(Number(quota))} in all: delete a file to upload another`;
    }
    const each = /file may be at most (\d+) bytes/.exec(error.message)?.[1];
    if (each !== undefined) {
      return `A file may be at most ${sizeInWords(Number(each))}`;
    }
    return 'Your file storage is full: delete a file to upload another';
  }
  return error.message === '' ? fallback : error.message;
}

/** A file's name as the server keeps it: trimmed, at most its length, never empty. */
export function assetName(file: File): string {
  return file.name.trim().slice(0, MAX_ASSET_NAME) || 'file';
}

/** The newest attachment in `role`, as the server lists them (oldest first); null when there is none. */
export function newestIn(attachments: readonly Attachment[], role: string): Attachment | null {
  return attachments.filter((one) => one.role === role).at(-1) ?? null;
}

/** A file's size as a person reads it: "820 bytes", "14 KB", "2.4 MB". */
export function fileSize(bytes: number): string {
  if (bytes < BYTES_PER_KB) {
    return `${String(bytes)} bytes`;
  }
  if (bytes < BYTES_PER_MB) {
    return `${String(Math.round(bytes / BYTES_PER_KB))} KB`;
  }
  return `${(bytes / BYTES_PER_MB).toFixed(1)} MB`;
}
