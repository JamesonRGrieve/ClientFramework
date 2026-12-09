// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { aclRbacExtension } from './index';

/** Stands in for a missing tab, so the heading assertion fails plainly. */
const NoTab = (): ReactElement => <p>No tab</p>;

describe('aclRbacExtension', () => {
  it("pairs with the server's acl_rbac extension", () => {
    expect(aclRbacExtension).toMatchObject({
      name: 'acl_rbac',
      serverExtension: 'acl_rbac',
      displayName: 'Role-Based Access Control',
    });
  });

  it('adds one management tab, for superadmin only', () => {
    const tabs = (aclRbacExtension.managementTabs ?? []).map(({ id, label, requireRole, priority }) => ({
      id,
      label,
      requireRole,
      priority,
    }));
    expect(tabs).toEqual([{ id: 'roles', label: 'Roles', requireRole: 'superadmin', priority: 10 }]);
  });

  it("shows the tab's settings panel", () => {
    const Tab = (aclRbacExtension.managementTabs ?? []).at(0)?.component ?? NoTab;
    render(<Tab />);
    expect(screen.getByRole('heading', { name: 'Role Management Settings' })).toBeInTheDocument();
  });
});
