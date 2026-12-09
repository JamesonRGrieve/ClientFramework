// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/external-vtt', () => {
  it('publishes the world events hook, its views and the stream’s address', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'EXTERNAL_VTT_ENDPOINT',
        'LiveWorld',
        'REVOKED_TEXT',
        'VttNoticeSchema',
        'WorldView',
        'keyNames',
        'useWorldEvents',
        'worldStreamPath',
      ].sort(),
    );
    expect(published.worldStreamPath('a b')).toBe('/v1/external_vtt/a%20b/stream');
  });
});
