// SPDX-License-Identifier: AGPL-3.0-or-later
// The package's component-test helper (never compiled into dist).
import { render, type RenderResult } from '@testing-library/react';
import { createElement, type ReactElement } from 'react';
import { vi } from 'vitest';
import { TestWrapper } from 'zephyrex/testing';
import { fetchFrom } from 'zephyrex/testing/msw';
import { recoveryQuestionsFixture, recoveryQuestionsHandlers, type RecoveryQuestionsStore } from './recoveryQuestions.mocks';

/** Renders `ui` under the Zephyrex test app, its requests answered by the recovery questions routes over `store`. */
export function renderRecoveryQuestions(
  ui: ReactElement,
  store: RecoveryQuestionsStore = { questions: recoveryQuestionsFixture() },
): RenderResult {
  vi.stubGlobal('fetch', vi.fn(fetchFrom(recoveryQuestionsHandlers(store))));
  return render(createElement(TestWrapper, null, ui));
}
