// SPDX-License-Identifier: AGPL-3.0-or-later
import { createElement, type ReactElement } from 'react';
import type { CspAdditions, ZephyrexClientExtension } from 'zephyrex';
import { paymentExtension as registered } from 'zephyrex/extensions';
import { type StripePricingTable, Subscribe } from './Subscribe';

/**
 * What Stripe's pricing table needs in the app's Content-Security-Policy: its script (which arrives
 * under 'strict-dynamic'; older browsers fall back to the host) and the frame it draws in.
 */
export const STRIPE_CSP_ADDITIONS = {
  'script-src': ['https://js.stripe.com'],
  'frame-src': ['https://js.stripe.com'],
} as const satisfies CspAdditions;

/**
 * The payment client extension for an app's `extensions`, with the app's pricing table (read from
 * its own configuration, e.g. `paymentExtension({ pricingTableId: process.env.NEXT_PUBLIC_… })`).
 * It adds the page a user without a subscription lands on (`<authPath>/subscribe`), where the auth
 * middleware sends a 402 from the server. The page is not session-only: the session check
 * answering 402 there would send the user to it again. With a pricing table, it also brings Stripe's
 * hosts into the app's Content-Security-Policy.
 */
export function paymentExtension(pricingTable: StripePricingTable = {}): ZephyrexClientExtension {
  // biome-ignore lint/correctness/noComponentHookFactories: Created once per call of this config-time factory, not per render, so its identity is stable.
  const SubscribePage = (): ReactElement => createElement(Subscribe, pricingTable);
  return {
    ...registered,
    authPages: [{ path: '/subscribe', component: SubscribePage }],
    // Stripe's hosts join the app's Content-Security-Policy only once it has a table to show.
    ...((pricingTable.pricingTableId ?? '') === '' ? {} : { contentSecurityPolicy: STRIPE_CSP_ADDITIONS }),
  };
}
