// SPDX-License-Identifier: AGPL-3.0-or-later
import { createElement, type ReactElement } from 'react';
import type { ZephyrexClientExtension } from 'zephyrex';
import { entitlementsExtension as registered } from 'zephyrex/extensions/entitlements';
import { type Checkout, PlanSeats } from './PlanSeats';

// Beside the account's other sections, after the sign-in ones.
const PLAN_PRIORITY = 80;

/**
 * The entitlements client extension for an app's `extensions`: the Plan and seats section, shown to
 * everyone signed in: the server scopes the seats to the caller's own, and a refusal (403) reads as
 * no seats. With `checkout` (how the app takes payment, e.g. `@zephyrex/payment`'s SquareCheckout),
 * the plans for sale can be bought there; without it they are listed with their prices.
 */
export function entitlementsExtension({ checkout }: { checkout?: Checkout } = {}): ZephyrexClientExtension {
  // biome-ignore lint/correctness/noComponentHookFactories: Created once per call of this config-time factory, not per render, so its identity is stable.
  const PlanSection = (): ReactElement => createElement(PlanSeats, checkout === undefined ? {} : { checkout });
  return {
    ...registered,
    managementTabs: [{ id: 'plan', label: 'Plan and seats', component: PlanSection, priority: PLAN_PRIORITY }],
  };
}
