// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { quotaExtension } from './index';

/** Stands in for a missing tab, so the heading assertion fails plainly. */
const NoTab = (): ReactElement => <p>No tab</p>;

describe('quotaExtension', () => {
  it("pairs with the server's quota extension", () => {
    expect(quotaExtension).toMatchObject({ name: 'quota', serverExtension: 'quota', displayName: 'Usage Quotas' });
  });

  it('adds one management tab, for everyone: it sets no requireRole', () => {
    const tabs = (quotaExtension.managementTabs ?? []).map(({ id, label, requireRole, priority }) => ({
      id,
      label,
      requireRole,
      priority,
    }));
    expect(tabs).toEqual([{ id: 'usage', label: 'Usage', priority: 45 }]);
  });

  it("shows the tab's settings panel", () => {
    const Tab = (quotaExtension.managementTabs ?? []).at(0)?.component ?? NoTab;
    render(<Tab />);
    expect(screen.getByRole('heading', { name: 'Usage Dashboard Settings' })).toBeInTheDocument();
  });
});
