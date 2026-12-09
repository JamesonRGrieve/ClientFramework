// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { authMarketplaceExtension } from './index';

/** Stands in for a missing tab, so the heading assertion fails plainly. */
const NoTab = (): ReactElement => <p>No tab</p>;

describe('authMarketplaceExtension', () => {
  it("pairs with the server's auth_marketplace extension", () => {
    expect(authMarketplaceExtension).toMatchObject({
      name: 'auth_marketplace',
      serverExtension: 'auth_marketplace',
      displayName: 'Marketplace',
    });
  });

  it('adds one management tab, for everyone: it sets no requireRole', () => {
    const tabs = (authMarketplaceExtension.managementTabs ?? []).map(({ id, label, requireRole, priority }) => ({
      id,
      label,
      requireRole,
      priority,
    }));
    expect(tabs).toEqual([{ id: 'marketplace', label: 'Marketplace', priority: 70 }]);
  });

  it("shows the tab's settings panel", () => {
    const Tab = (authMarketplaceExtension.managementTabs ?? []).at(0)?.component ?? NoTab;
    render(<Tab />);
    expect(screen.getByRole('heading', { name: 'Marketplace Settings' })).toBeInTheDocument();
  });
});
