// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, fireEvent, render, screen } from '@testing-library/react';
import { getGravatarUrl } from '@zephyrex/auth/gravatar';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emailInitials, NavUser, UserAvatar, userInitials } from './NavUser';
import { SidebarProvider } from '@/components/ui/sidebar';
import type * as Hooks from '@/lib/zephyrex/hooks';
import { ApiError } from '@/lib/zephyrex/client';
import { useHasSession, useUser } from '@/lib/zephyrex/hooks';
import { TestWrapper } from '@/testing/TestWrapper';

vi.mock('@zephyrex/auth/gravatar', () => ({ getGravatarUrl: vi.fn(() => 'https://gravatar.example/avatar') }));
vi.mock('@/lib/zephyrex/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof Hooks>()),
  useUser: vi.fn(),
  useHasSession: vi.fn(() => false),
}));

const ADA = { email: 'ada@example.com', first_name: 'Ada', last_name: 'Lovelace' };

describe('UserAvatar', () => {
  afterEach(() => {
    vi.mocked(getGravatarUrl).mockClear();
  });

  it("asks Gravatar for the user's picture, with their initials meanwhile", () => {
    const view = render(
      <TestWrapper>
        <UserAvatar user={ADA} />
      </TestWrapper>,
    );
    expect(getGravatarUrl).toHaveBeenCalledWith('ada@example.com');
    expect(view.getByText('AL')).toBeInTheDocument();
  });

  it('never sends the email to Gravatar when the app turns it off', () => {
    const view = render(
      <TestWrapper config={{ app: { name: 'Test App' }, security: { thirdParty: { gravatar: false } } }}>
        <UserAvatar user={ADA} />
      </TestWrapper>,
    );
    expect(getGravatarUrl).not.toHaveBeenCalled();
    expect(view.getByText('AL')).toBeInTheDocument();
  });
});

describe('userInitials', () => {
  it('is the first letter of each name, capitalised', () => {
    expect(userInitials({ first_name: 'ada', last_name: ' lovelace' })).toBe('AL');
  });

  it('is null without both names', () => {
    expect(userInitials({ first_name: 'Ada', last_name: '' })).toBeNull();
    expect(userInitials({ first_name: '  ', last_name: 'Lovelace' })).toBeNull();
    expect(userInitials({ first_name: null })).toBeNull();
    expect(userInitials({})).toBeNull();
  });
});

describe('emailInitials', () => {
  it('takes the first letters of the address before the @, so a person with no name still has initials', () => {
    expect(emailInitials('ada.lovelace@example.com')).toBe('AL');
    expect(emailInitials(ADA.email)).toBe('A');
    expect(emailInitials('42@example.com')).toBeNull();
  });

  it('shows them in the avatar when the person gave no name', () => {
    const view = render(
      <TestWrapper>
        <UserAvatar user={{ email: 'sam.rivera@example.com' }} />
      </TestWrapper>,
    );
    expect(view.getByText('SR')).toBeInTheDocument();
  });
});

describe('NavUser', () => {
  it('names the account button while the user is still loading', () => {
    // Only skeletons inside: without a label the button has no accessible name (axe button-name).
    vi.mocked(useUser).mockReturnValue({ data: undefined, error: undefined, isValidating: true, isLoading: true, mutate: vi.fn() });
    render(
      <TestWrapper>
        <SidebarProvider>
          <NavUser />
        </SidebarProvider>
      </TestWrapper>,
    );
    expect(screen.getByRole('button', { name: 'Your account' })).toBeInTheDocument();
  });

  it('offers a signed-out visitor "Sign in" with an icon, not initials', () => {
    vi.mocked(useUser).mockReturnValue({ data: undefined, error: undefined, isValidating: false, isLoading: false, mutate: vi.fn() });
    render(
      <TestWrapper>
        <SidebarProvider>
          <NavUser />
        </SidebarProvider>
      </TestWrapper>,
    );
    const button = screen.getByRole('button', { name: 'Sign in' });
    expect(button).not.toHaveTextContent('SI');
    expect(button.querySelector('svg')).not.toBeNull();
  });
});

describe('NavUser when the account does not load', () => {
  const shell = (): ReturnType<typeof render> =>
    render(
      <TestWrapper>
        <SidebarProvider>
          <NavUser />
        </SidebarProvider>
      </TestWrapper>,
    );
  const failing = (problem: Error, mutate = vi.fn(async () => Promise.resolve(undefined))): typeof mutate => {
    vi.mocked(useUser).mockReturnValue({ data: undefined, error: problem, isValidating: false, isLoading: false, mutate });
    return mutate;
  };

  afterEach(() => {
    vi.mocked(useHasSession).mockReturnValue(false);
  });

  it('tells a signed-in person their account did not load, and tries again in place', async () => {
    vi.mocked(useHasSession).mockReturnValue(true);
    let finish = (): void => undefined;
    const mutate = failing(
      new ApiError(500, JSON.stringify({ detail: 'Database unavailable' })),
      vi.fn(async () => new Promise<undefined>((resolve) => { finish = () => { resolve(undefined); }; })),
    );
    shell();
    const button = screen.getByRole('button', { name: /Couldn’t load your account/ });
    expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveTextContent('Trying again…');
    // A second click while the first try runs asks nothing more.
    fireEvent.click(button);
    expect(mutate).toHaveBeenCalledTimes(1);
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    expect(button).toHaveAttribute('aria-busy', 'false');
  });

  it('offers to sign in when the server says the session is gone', () => {
    vi.mocked(useHasSession).mockReturnValue(true);
    failing(new ApiError(401, JSON.stringify({ detail: 'Not signed in' })));
    shell();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('offers to sign in when there is no session, whatever the error', () => {
    failing(new Error('Network down'));
    shell();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Couldn’t load/ })).not.toBeInTheDocument();
  });
});
