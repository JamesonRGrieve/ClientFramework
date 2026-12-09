// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { aiTuningExtension as registered } from 'zephyrex/extensions';
import { TUNING_PATH } from './routes';
import { TuningJobPage } from './TuningJobPage';
import { TuningJobsPage } from './TuningJobsPage';

/** The AI tuning client extension with its pages and menu entry, for an app's `extensions`. */
export const aiTuningExtension: ZephyrexClientExtension = {
  ...registered,
  privateRoutes: [TUNING_PATH],
  pages: [
    { path: TUNING_PATH, component: TuningJobsPage },
    { path: `${TUNING_PATH}/:jobId`, component: TuningJobPage },
  ],
  navItems: [{ title: 'Fine-tuning', url: TUNING_PATH }],
};
