// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import {
  type Attachment,
  AttachmentSchema,
  assetContentPath,
  fileSize,
  assetName,
  isPicture,
  MAX_ASSET_BYTES,
  newestIn,
  ROLE_PATTERN,
  sizeInWords,
  uploadFailure,
  uploadProblem,
} from './attachmentsModel';

const PDF = 'application/pdf';

const fileOf = (size: number, type: string, name = 'map.png'): File => new File([new Uint8Array(size)], name, { type });

const link = (id: string, role: string): Attachment => ({
  id,
  asset_id: `asset-${id}`,
  target_entity_type: 'location',
  target_entity_id: 'terra',
  role,
});

describe('uploadProblem', () => {
  it('takes a picture or a PDF within the size', () => {
    expect(uploadProblem(fileOf(10, 'image/png'))).toBeNull();
    expect(uploadProblem(fileOf(10, PDF, 'brief.pdf'))).toBeNull();
  });

  it('refuses what the server refuses, in its words', () => {
    expect(uploadProblem(fileOf(10, 'text/plain', 'a.txt'))).toBe('Upload a picture or a PDF');
    expect(uploadProblem(fileOf(0, 'image/png'))).toBe('The file is empty');
    expect(uploadProblem(fileOf(MAX_ASSET_BYTES + 1, 'image/png'))).toBe('A file may be at most 10 MB');
  });
});

describe('the rest of the model', () => {
  it('names a file within the length, never empty', () => {
    expect(assetName(fileOf(1, 'image/png', `  ${'x'.repeat(250)}.png `))).toHaveLength(200);
    expect(assetName(fileOf(1, 'image/png', '   '))).toBe('file');
  });

  it('reads an asset’s bytes at its content path', () => {
    expect(assetContentPath('a b')).toBe('/v1/asset/a%20b/content');
  });

  it('tells pictures from documents', () => {
    expect(isPicture('image/webp')).toBe(true);
    expect(isPicture(PDF)).toBe(false);
  });

  it('takes the newest attachment in a role', () => {
    expect(
      newestIn([link('1', 'primary_image'), link('2', 'gallery'), link('3', 'primary_image')], 'primary_image')?.id,
    ).toBe('3');
    expect(newestIn([link('2', 'gallery')], 'primary_image')).toBeNull();
  });

  it('allows short snake_case roles', () => {
    expect(['primary_image', 'header_image', 'document'].every((role) => ROLE_PATTERN.test(role))).toBe(true);
    expect(['Primary', '1st', 'a-b', 'x'.repeat(41)].some((role) => ROLE_PATTERN.test(role))).toBe(false);
  });
});

describe('an attachment as the record’s list gives it', () => {
  it('carries its file’s name, type and size, and reads without them from a create', () => {
    const row = { id: 'a1', asset_id: 's1', target_entity_type: 'location', target_entity_id: 'terra', role: 'gallery' };
    expect(AttachmentSchema.parse({ ...row, asset: { name: 'map.pdf', content_type: PDF, size: 9 } }).asset).toEqual({
      name: 'map.pdf',
      content_type: PDF,
      size: 9,
    });
    expect(AttachmentSchema.parse(row).asset).toBeUndefined();
  });

  it('names a size as a person reads it', () => {
    expect([fileSize(820), fileSize(14_336), fileSize(2_516_582)]).toEqual(['820 bytes', '14 KB', '2.4 MB']);
  });
});

/** A failure as the client throws it: the server's detail, and its status. */
const answered = (status: number, detail: string): Error => Object.assign(new Error(detail), { status });

describe('uploadFailure', () => {
  it('says a file is not what its type claims (415)', () => {
    expect(uploadFailure(answered(415, 'The file is not a image/png file'))).toBe(
      'The file is not what its type says (was it renamed?)',
    );
  });

  it('reads the quota from the answer, whatever the server sets it to (413)', () => {
    const detail = (bytes: number): string =>
      `Your files may hold at most ${String(bytes)} bytes together; delete one to upload another`;
    expect(uploadFailure(answered(413, detail(536_870_912)))).toBe(
      'Your files may hold at most 512 MB in all: delete a file to upload another',
    );
    expect(uploadFailure(answered(413, detail(1_610_612_736)))).toBe(
      'Your files may hold at most 1.5 GB in all: delete a file to upload another',
    );
  });

  it('says a single file is too big, or the storage full when the answer names no size (413)', () => {
    expect(uploadFailure(answered(413, 'A file may be at most 10485760 bytes'))).toBe('A file may be at most 10 MB');
    expect(uploadFailure(answered(413, 'The request body is too large'))).toBe(
      'Your file storage is full: delete a file to upload another',
    );
  });

  it('keeps any other failure in its own words', () => {
    expect(uploadFailure(answered(404, 'Record not found'))).toBe('Record not found');
    expect(uploadFailure(undefined)).toBe('The file could not be saved');
    expect(sizeInWords(2_097_152)).toBe('2 MB');
  });
});
