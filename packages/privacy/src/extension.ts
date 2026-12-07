// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { privacyExtension as registered } from 'zephyrex/extensions/privacy';
import { LegalHolds } from './LegalHolds';

const LEGAL_HOLDS_PRIORITY = 85;

/**
 * The privacy client extension, for an app's `extensions`: legal holds, as a tab of the account page
 * that only a superadmin sees. The server answers only ROOT, so the tab is gated on superadmin until
 * the client can tell ROOT apart.
 */
export const privacyExtension: ZephyrexClientExtension = {
  ...registered,
  managementTabs: [
    {
      id: 'legal-holds',
      label: 'Legal holds',
      component: LegalHolds,
      requireRole: 'superadmin',
      priority: LEGAL_HOLDS_PRIORITY,
    },
  ],
};
