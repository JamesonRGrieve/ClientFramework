// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { cloudExtension as registered } from 'zephyrex/extensions';
import { CloudFiles } from './CloudFiles';

const CLOUD_FILES_PRIORITY = 40;

/**
 * The cloud client extension, for an app's `extensions`: the user's own Google Drive files on their
 * account page. The server's object stores stay its own abilities, configured on the provider pages.
 */
export const cloudExtension: ZephyrexClientExtension = {
  ...registered,
  managementTabs: [{ id: 'cloud-files', label: 'Cloud files', component: CloudFiles, priority: CLOUD_FILES_PRIORITY }],
};
