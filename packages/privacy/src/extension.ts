// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { privacyExtension as registered } from 'zephyrex/extensions/privacy';
import { LegalHolds } from './LegalHolds';

const LEGAL_HOLDS_PRIORITY = 85;

/**
 * The privacy client extension, for an app's `extensions`: legal holds, as a tab of the account page
 * that only the server's ROOT account sees (GET /v1/user's is_root): the server answers only ROOT.
 */
export const privacyExtension: ZephyrexClientExtension = {
  ...registered,
  managementTabs: [
    {
      id: 'legal-holds',
      label: 'Legal holds',
      component: LegalHolds,
      requireRole: 'root',
      priority: LEGAL_HOLDS_PRIORITY,
    },
  ],
};
