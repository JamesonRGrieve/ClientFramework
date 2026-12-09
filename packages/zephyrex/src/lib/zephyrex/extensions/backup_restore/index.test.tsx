// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { backupRestoreExtension } from './index';

/** Stands in for a missing tab, so the heading assertion fails plainly. */
const NoTab = (): ReactElement => <p>No tab</p>;

describe('backupRestoreExtension', () => {
  it("pairs with the server's backup_restore extension", () => {
    expect(backupRestoreExtension).toMatchObject({
      name: 'backup_restore',
      serverExtension: 'backup_restore',
      displayName: 'Backup & Restore',
    });
  });

  it('adds one management tab, for superadmin only', () => {
    const tabs = (backupRestoreExtension.managementTabs ?? []).map(({ id, label, requireRole, priority }) => ({
      id,
      label,
      requireRole,
      priority,
    }));
    expect(tabs).toEqual([{ id: 'backup', label: 'Backup & Restore', requireRole: 'superadmin', priority: 80 }]);
  });

  it("shows the tab's settings panel", () => {
    const Tab = (backupRestoreExtension.managementTabs ?? []).at(0)?.component ?? NoTab;
    render(<Tab />);
    expect(screen.getByRole('heading', { name: 'Backup & Restore Settings' })).toBeInTheDocument();
  });
});
