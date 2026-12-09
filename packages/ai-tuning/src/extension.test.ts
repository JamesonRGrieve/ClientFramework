// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { aiTuningExtension as registered } from 'zephyrex/extensions';
import { aiTuningExtension } from './extension';
import { TuningJobPage } from './TuningJobPage';
import { TuningJobsPage } from './TuningJobsPage';

describe('aiTuningExtension', () => {
  it('is the registered ai_tuning extension, with its pages and a menu entry', () => {
    expect(aiTuningExtension).toMatchObject({ name: 'ai_tuning', serverExtension: 'ai_tuning' });
    expect(aiTuningExtension.description).toBe(registered.description);
    expect(aiTuningExtension.pages).toEqual([
      { path: '/tuning', component: TuningJobsPage },
      { path: '/tuning/:jobId', component: TuningJobPage },
    ]);
    expect(aiTuningExtension.navItems).toEqual([{ title: 'Fine-tuning', url: '/tuning' }]);
  });

  it('keeps its pages behind sign-in', () => {
    expect(aiTuningExtension.privateRoutes).toEqual(['/tuning']);
  });
});
