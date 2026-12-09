// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as published from './index';

describe('@zephyrex/ai-tuning', () => {
  it('publishes the pages, the reads and writes behind them, and the extension that mounts them', () => {
    expect(Object.keys(published).sort()).toEqual(
      [
        'JobCheckpointSchema',
        'JobEventSchema',
        'KEY_REFUSED',
        'ProviderJobSchema',
        'TUNING_JOB_ENDPOINT',
        'TUNING_PATH',
        'TUNING_PROVIDERS',
        'TuningJobPage',
        'TuningJobSchema',
        'TuningJobsPage',
        'accountJobs',
        'aiTuningExtension',
        'cancelTuningJob',
        'isFinished',
        'jobCheckpoints',
        'jobEvents',
        'refreshTuningJob',
        'statusWords',
        'submitTuningJob',
        'tuningJobPagePath',
        'tuningProblem',
        'useProviderPage',
        'useTuningAccounts',
        'useTuningJob',
        'useTuningJobs',
      ].sort(),
    );
  });
});
