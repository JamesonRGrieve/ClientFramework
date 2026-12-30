// SPDX-License-Identifier: AGPL-3.0-or-later
// The package's component-test helper (never compiled into dist).
import { render, type RenderResult } from '@testing-library/react';
import { createElement, type ReactElement } from 'react';
import { vi } from 'vitest';
import { TestWrapper, withSession } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { gatheringsFixture, gatheringsHandlers, type GatheringsStore, ME } from './gatherings.mocks';

/** Renders `ui` signed in as `viewer` under the Zephyrex test app, its requests answered by the gatherings routes over `store`. */
export function renderGatherings(
  ui: ReactElement,
  store: GatheringsStore = gatheringsFixture(),
  viewer: string = ME,
): RenderResult {
  withSession();
  vi.stubGlobal('fetch', vi.fn(fetchFrom(gatheringsHandlers(store, viewer))));
  return render(createElement(TestWrapper, null, ui));
}
