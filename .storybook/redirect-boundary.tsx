// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';

/**
 * Stands in for Next's RedirectBoundary in Storybook. @storybook/nextjs 10.6.1 wraps every app-router
 * story in it, and Next 16.4's version calls the real useRouter, which reads
 * LayoutRouterContext.parentRenderTree.data; Storybook's mocked layout context has no
 * parentRenderTree, so every story failed with "Cannot read properties of undefined (reading
 * 'data')". The boundary only catches redirect() calls, which no story makes. Drop this file and
 * its alias in main.ts once @storybook/nextjs supplies parentRenderTree.
 */
export function RedirectBoundary({ children }: { children: ReactNode }): ReactNode {
  return children;
}
