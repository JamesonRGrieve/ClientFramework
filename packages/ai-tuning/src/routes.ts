// SPDX-License-Identifier: AGPL-3.0-or-later
/** Where the fine-tuning pages mount in the app (the extension's routes and links). */
export const TUNING_PATH = '/tuning';

export const tuningJobPagePath = (jobId: string): string => `${TUNING_PATH}/${encodeURIComponent(jobId)}`;
