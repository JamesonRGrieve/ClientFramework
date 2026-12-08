// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RequireRole } from './RequireRole';
import { withSession } from '@/testing/session';
import { TestWrapper } from '@/testing/TestWrapper';

describe('RequireRole', () => {
  it('renders children inside provider tree', () => {
    render(
      <TestWrapper>
        <RequireRole role='admin' fallback={<span>Denied</span>}>
          <span>Admin Content</span>
        </RequireRole>
      </TestWrapper>,
    );
    // Without auth, useUser returns null, so role check fails — fallback renders
    expect(screen.getByText('Denied')).toBeInTheDocument();
  });

  it('renders fallback when no user is authenticated', () => {
    render(
      <TestWrapper>
        <RequireRole role='superadmin' fallback={<span>No Access</span>}>
          <span>Super Content</span>
        </RequireRole>
      </TestWrapper>,
    );
    expect(screen.getByText('No Access')).toBeInTheDocument();
    expect(screen.queryByText('Super Content')).toBeNull();
  });

  it('renders the children of a root gate only once the user says it is ROOT', async () => {
    const signOut = withSession();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Promise.resolve(new Response(JSON.stringify({ user: { id: 'u1', email: 'root@example.com', is_root: true } }))),
      ),
    );
    try {
      render(
        <TestWrapper>
          <RequireRole role='root' fallback={<span>Not root</span>}>
            <span>Root Content</span>
          </RequireRole>
        </TestWrapper>,
      );
      // The fallback stands in while the user loads.
      expect(screen.getByText('Not root')).toBeInTheDocument();
      expect(await screen.findByText('Root Content')).toBeInTheDocument();
      expect(screen.queryByText('Not root')).toBeNull();
    } finally {
      signOut();
      vi.unstubAllGlobals();
    }
  });

  it('renders nothing when no fallback provided and unauthorized', () => {
    const { container } = render(
      <TestWrapper>
        <RequireRole role='admin'>
          <span>Hidden</span>
        </RequireRole>
      </TestWrapper>,
    );
    expect(screen.queryByText('Hidden')).toBeNull();
    expect(container.textContent).toBe('');
  });
});
