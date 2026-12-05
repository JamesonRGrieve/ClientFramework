// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import { usePathname } from 'next/navigation';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SidebarContent, SidebarContentProvider } from './SidebarContentManager';
import { SidebarContext } from './SidebarContext';
import { SidebarProvider } from '@/components/ui/sidebar';

const CONTEXT = 'Members and roles';
const TEAM = '/team';
const COLLAPSE = /collapse sidebar/i;

function renderShell(page: React.ReactNode, visibleOn?: readonly string[]) {
  return render(
    <SidebarContentProvider>
      <SidebarProvider>
        {page}
        <SidebarContext {...(visibleOn === undefined ? {} : { visibleOn })} />
      </SidebarProvider>
    </SidebarContentProvider>,
  );
}

const withContext = (
  <SidebarContent title='Team details'>
    <p>{CONTEXT}</p>
  </SidebarContent>
);

describe('SidebarContext', () => {
  afterEach(() => {
    vi.mocked(usePathname).mockReturnValue('/');
  });

  it('shows on any page that declares context', () => {
    vi.mocked(usePathname).mockReturnValue('/anywhere/at-all');
    const view = renderShell(withContext);
    expect(view.getByText(CONTEXT)).toBeInTheDocument();
    expect(view.getByRole('heading', { name: 'Team details' })).toBeInTheDocument();
  });

  it('shows nothing on a page with no context, whatever its path', () => {
    vi.mocked(usePathname).mockReturnValue(TEAM);
    const view = renderShell(null);
    expect(view.queryByRole('button', { name: COLLAPSE })).not.toBeInTheDocument();
  });

  it('follows visibleOn instead when the app passes it', () => {
    vi.mocked(usePathname).mockReturnValue('/elsewhere');
    const hidden = renderShell(withContext, [TEAM]);
    expect(hidden.queryByText(CONTEXT)).not.toBeInTheDocument();
    hidden.unmount();
    vi.mocked(usePathname).mockReturnValue('/team/7');
    const shown = renderShell(null, [TEAM]);
    expect(shown.getByRole('button', { name: COLLAPSE })).toBeInTheDocument();
  });
});
