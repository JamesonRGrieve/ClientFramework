// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { authPrivacyExtension } from './index';

/** Stands in for a missing tab, so the heading assertion fails plainly. */
const NoTab = (): ReactElement => <p>No tab</p>;

describe('authPrivacyExtension', () => {
  it("pairs with the server's auth_privacy extension", () => {
    expect(authPrivacyExtension).toMatchObject({
      name: 'auth_privacy',
      serverExtension: 'auth_privacy',
      displayName: 'Privacy Settings',
    });
  });

  it('adds one management tab, for everyone: it sets no requireRole', () => {
    const tabs = (authPrivacyExtension.managementTabs ?? []).map(({ id, label, requireRole, priority }) => ({
      id,
      label,
      requireRole,
      priority,
    }));
    expect(tabs).toEqual([{ id: 'privacy', label: 'Privacy', priority: 35 }]);
  });

  it("shows the tab's settings panel", () => {
    const Tab = (authPrivacyExtension.managementTabs ?? []).at(0)?.component ?? NoTab;
    render(<Tab />);
    expect(screen.getByRole('heading', { name: 'Privacy Settings' })).toBeInTheDocument();
  });
});
