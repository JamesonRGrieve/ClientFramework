// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SidebarLogo } from './SidebarMain';
import { TestWrapper } from '@/testing/TestWrapper';

describe('SidebarLogo', () => {
  it("shows the app's name from its config", () => {
    const view = render(
      <TestWrapper>
        <SidebarLogo />
      </TestWrapper>,
    );
    expect(view.getByText('Test App')).toBeInTheDocument();
  });

  it('centres the mark and name, with equal space on every side', () => {
    const view = render(
      <TestWrapper>
        <SidebarLogo />
      </TestWrapper>,
    );
    const row = view.getByText('Test App').closest('div.flex');
    expect(row).toHaveClass('justify-center', 'p-2');
    expect(view.getByText('Test App').parentElement).toHaveClass('text-center');
  });

  it("shows the app's logo when it has one", () => {
    const view = render(
      <TestWrapper config={{ app: { name: 'Test App', logo: () => <svg data-testid='logo' /> } }}>
        <SidebarLogo />
      </TestWrapper>,
    );
    expect(view.getByTestId('logo')).toBeInTheDocument();
  });

  it('writes the name as the brand does, when the app gives one', () => {
    const view = render(
      <TestWrapper config={{ app: { name: 'Test App', brandName: 'test app' } }}>
        <SidebarLogo />
      </TestWrapper>,
    );
    expect(view.getByText('test app')).toBeInTheDocument();
    expect(view.queryByText('Test App')).not.toBeInTheDocument();
  });
});
