// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/gatherings', () => {
  it('publishes the pages, the form, the reads and writes, the model, and the extension that mounts them', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'ANSWERS',
        'GATHERINGS_ENDPOINT',
        'GATHERINGS_PATH',
        'GatheringForm',
        'GatheringSchema',
        'GatheringView',
        'GatheringsPage',
        'LIMITS',
        'STALE_GATHERING',
        'TOO_MANY_NOTICES',
        'answerLabel',
        'gatheringIcs',
        'gatheringsApi',
        'gatheringsExtension',
        'standing',
        'useGathering',
        'useMyGatherings',
      ].sort(),
    );
  });
});
