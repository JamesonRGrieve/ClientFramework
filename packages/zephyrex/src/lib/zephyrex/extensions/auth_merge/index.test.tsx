// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { authMergeExtension } from './index';

/** Stands in for a missing tab, so the heading assertion fails plainly. */
const NoTab = (): ReactElement => <p>No tab</p>;

describe('authMergeExtension', () => {
  it("pairs with the server's auth_merge extension", () => {
    expect(authMergeExtension).toMatchObject({
      name: 'auth_merge',
      serverExtension: 'auth_merge',
      displayName: 'Account Merge',
    });
  });

  it('adds one management tab, for admin only', () => {
    const tabs = (authMergeExtension.managementTabs ?? []).map(({ id, label, requireRole, priority }) => ({
      id,
      label,
      requireRole,
      priority,
    }));
    expect(tabs).toEqual([{ id: 'merge', label: 'Merge Accounts', requireRole: 'admin', priority: 60 }]);
  });

  it("shows the tab's settings panel", () => {
    const Tab = (authMergeExtension.managementTabs ?? []).at(0)?.component ?? NoTab;
    render(<Tab />);
    expect(screen.getByRole('heading', { name: 'Account Merge Settings' })).toBeInTheDocument();
  });
});
