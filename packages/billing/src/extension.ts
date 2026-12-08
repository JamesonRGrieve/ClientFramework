// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ZephyrexClientExtension } from 'zephyrex';
import { billingExtension as registered } from 'zephyrex/extensions';
import { CostReport } from './CostReport';

// After Plan and seats (80): what the plan's calls have cost.
const SPEND_PRIORITY = 82;

/**
 * The billing client extension for an app's `extensions`: the Spend section on the account page.
 * Every signed-in user sees it, since the server shows each their own spend and that of the teams
 * they administer (a plain team member gets an empty report).
 */
export const billingExtension: ZephyrexClientExtension = {
  ...registered,
  managementTabs: [{ id: 'spend', label: 'Spend', component: CostReport, priority: SPEND_PRIORITY }],
};
