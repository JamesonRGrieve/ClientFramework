// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/cloud', () => {
  it('publishes the picker, the account tab, the cloud API and the extension that mounts them', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'CLOUD_ENDPOINT',
        'CloudFileContentSchema',
        'CloudFilePicker',
        'CloudFileSchema',
        'CloudFiles',
        'GOOGLE_DRIVE',
        'GOOGLE_DRIVE_NAME',
        'MAX_SEARCH_LENGTH',
        'cloudExtension',
        'cloudRefusal',
        'filesPath',
        'readCloudFile',
        'useCloudFiles',
      ].sort(),
    );
    expect(published.CLOUD_ENDPOINT).toBe('/v1/cloud');
    expect(published.MAX_SEARCH_LENGTH).toBe(200);
  });
});
