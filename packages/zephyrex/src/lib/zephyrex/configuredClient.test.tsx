// SPDX-License-Identifier: AGPL-3.0-or-later
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { ConfiguredClient, useConfiguredClient, useHasAccounts } from './configuredClient';

/** A wrapper holding a ConfiguredClient for `baseUrl`, with or without accounts. */
function inside(baseUrl: string, accounts: boolean): (props: { children: ReactNode }) => ReactNode {
  return function Inside({ children }: { children: ReactNode }): ReactNode {
    return (
      <ConfiguredClient baseUrl={baseUrl} accounts={accounts}>
        {children}
      </ConfiguredClient>
    );
  };
}

describe('ConfiguredClient', () => {
  it('hands down a client for its base URL', () => {
    const { result } = renderHook(() => useConfiguredClient(), { wrapper: inside('https://api.example.com/', true) });
    expect(result.current.url('/v1/user')).toBe('https://api.example.com/v1/user');
  });

  it('keeps one client across renders while its base URL stands', () => {
    const { result, rerender } = renderHook(() => useConfiguredClient(), { wrapper: inside('', true) });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });

  it('says whether the app has accounts', () => {
    expect(renderHook(() => useHasAccounts(), { wrapper: inside('', false) }).result.current).toBe(false);
    expect(renderHook(() => useHasAccounts(), { wrapper: inside('', true) }).result.current).toBe(true);
  });
});

describe('outside a ConfiguredClient', () => {
  it('has no client to give, and says so', () => {
    expect(() => renderHook(() => useConfiguredClient())).toThrow('useClient must be used within a ZephyrexProvider');
  });

  it('counts the app as having accounts, so a hook rendered alone still waits for a session', () => {
    expect(renderHook(() => useHasAccounts()).result.current).toBe(true);
  });
});
