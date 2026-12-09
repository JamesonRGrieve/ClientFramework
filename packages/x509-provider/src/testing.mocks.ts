// SPDX-License-Identifier: AGPL-3.0-or-later
// The package's component-test helper (never compiled into dist).
import { render, type RenderResult } from '@testing-library/react';
import { createElement, type ReactElement } from 'react';
import { vi } from 'vitest';
import { TestWrapper } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { x509Fixture, x509Handlers, type X509Store } from './x509.mocks';

/** Renders `ui` under the Zephyrex test app, its requests answered by the x509_provider routes over `store`. */
export function renderX509(ui: ReactElement, store: X509Store = x509Fixture()): RenderResult {
  vi.stubGlobal('fetch', vi.fn(fetchFrom(x509Handlers(store))));
  return render(createElement(TestWrapper, null, ui));
}
