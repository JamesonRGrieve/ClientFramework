// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useUser } from '../hooks';
import type { RoleGate } from '../roleGate';
import { RequireRole } from './RequireRole';
import { withoutSession, withSession } from '@/testing/session';
import { TestWrapper } from '@/testing/TestWrapper';

/** An app still on the deprecated alias: the props it passes, spread so only RequireRole names `role`. */
interface ByRole {
  role: RoleGate;
  fallback: ReactNode;
  children: ReactNode;
}

/** Says when the user has loaded, so what follows reads settled gates. */
function Loaded(): ReactNode {
  const { isLoading } = useUser();
  return isLoading ? null : <span>loaded</span>;
}

/** `gate` and the deprecated `role`, each set to `gate`, side by side. */
function BothProps({ gate }: { gate: RoleGate }): ReactNode {
  const byRole: ByRole = { role: gate, fallback: 'no', children: 'yes' };
  return (
    <>
      <span data-testid='gate'>
        <RequireRole gate={gate} fallback='no'>
          yes
        </RequireRole>
      </span>
      <span data-testid='role'>
        <RequireRole {...byRole} />
      </span>
    </>
  );
}

const GATES: RoleGate[] = ['admin', 'superadmin', 'root'];
/** Who is signed in, and whether the server says it is ROOT. */
const SIGNED_IN: [string, boolean][] = [
  ['ROOT', true],
  ['a signed-in account other than ROOT', false],
];
/** Each of them with each gate. */
const SIGNED_IN_CASES = SIGNED_IN.flatMap(([who, isRoot]) =>
  GATES.map((gate): [string, RoleGate, boolean] => [who, gate, isRoot]),
);

describe('RequireRole', () => {
  // First in the file: the process names the deprecated prop once, at its first use.
  it('names the deprecated role prop once in development, and gate never', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const byRole: ByRole = { role: 'admin', fallback: null, children: null };
      render(
        <TestWrapper>
          <RequireRole gate='admin'>{null}</RequireRole>
        </TestWrapper>,
      );
      expect(warn).not.toHaveBeenCalled();
      render(
        <TestWrapper>
          <RequireRole {...byRole} />
          <RequireRole {...byRole} />
        </TestWrapper>,
      );
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(
        "[zephyrex] RequireRole's role prop is deprecated; use gate, which takes the same values.",
      );
    } finally {
      warn.mockRestore();
    }
  });

  it.each(SIGNED_IN_CASES)('gate and role decide alike for %s, gate %s', async (_who, gate, isRoot) => {
    const signOut = withSession();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Promise.resolve(
          new Response(JSON.stringify({ user: { id: 'u1', email: 'u1@example.com', is_root: isRoot } }), {
            headers: { 'content-type': 'application/json' },
          }),
        ),
      ),
    );
    try {
      const view = render(
        <TestWrapper>
          <Loaded />
          <BothProps gate={gate} />
        </TestWrapper>,
      );
      await view.findByText('loaded');
      const expected = gate === 'root' && isRoot ? 'yes' : 'no';
      await waitFor(() => {
        expect(view.getByTestId('gate').textContent).toBe(expected);
      });
      expect(view.getByTestId('role').textContent).toBe(expected);
    } finally {
      signOut();
      vi.unstubAllGlobals();
    }
  });

  it('gate and role decide alike for a signed-out visitor', () => {
    const signIn = withoutSession();
    try {
      for (const gate of GATES) {
        const view = render(
          <TestWrapper>
            <BothProps gate={gate} />
          </TestWrapper>,
        );
        expect(view.getByTestId('gate').textContent).toBe('no');
        expect(view.getByTestId('role').textContent).toBe('no');
        view.unmount();
      }
    } finally {
      signIn();
    }
  });

  it('renders children inside provider tree', () => {
    render(
      <TestWrapper>
        <RequireRole gate='admin' fallback={<span>Denied</span>}>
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
        <RequireRole gate='superadmin' fallback={<span>No Access</span>}>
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
          <RequireRole gate='root' fallback={<span>Not root</span>}>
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
        <RequireRole gate='admin'>
          <span>Hidden</span>
        </RequireRole>
      </TestWrapper>,
    );
    expect(screen.queryByText('Hidden')).toBeNull();
    expect(container.textContent).toBe('');
  });
});
