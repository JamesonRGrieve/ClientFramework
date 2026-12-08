// SPDX-License-Identifier: AGPL-3.0-or-later
// The package's component-test helper (never compiled into dist).
import { render, type RenderResult } from '@testing-library/react';
import { createElement, type ReactElement } from 'react';
import { vi } from 'vitest';
import { TestWrapper } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { billingFixture, billingHandlers, type BillingStore } from './billing.mocks';

/** Renders `ui` under the Zephyrex test app, its requests answered by the cost summary routes over `store`. */
export function renderBilling(ui: ReactElement, store: BillingStore = billingFixture()): RenderResult {
  vi.stubGlobal('fetch', vi.fn(fetchFrom(billingHandlers(store))));
  return render(createElement(TestWrapper, null, ui));
}
