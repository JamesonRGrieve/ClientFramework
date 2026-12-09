// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DocsLayout } from './DocsLayout';
import { SidebarProvider } from '@/components/ui/sidebar';

describe('DocsLayout', () => {
  it('puts the docs page in the one main landmark, beside the sidebar', () => {
    const view = render(
      <SidebarProvider>
        <DocsLayout>
          <h1>Getting started</h1>
        </DocsLayout>
      </SidebarProvider>,
    );
    expect(view.getAllByRole('main')).toHaveLength(1);
    expect(within(view.getByRole('main')).getByRole('heading', { level: 1, name: 'Getting started' })).toBeInTheDocument();
  });

  it('renders an empty inset while a route has nothing yet', () => {
    const view = render(
      <SidebarProvider>
        <DocsLayout>{null}</DocsLayout>
      </SidebarProvider>,
    );
    expect(view.getByRole('main').textContent).toBe('');
  });
});
