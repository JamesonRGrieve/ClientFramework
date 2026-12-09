// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, renderHook, screen } from '@testing-library/react';
import { useSWRConfig } from 'swr';
import { describe, expect, it } from 'vitest';
import { useZephyrexConfig } from '../lib/zephyrex/ZephyrexProvider';
import { TestWrapper, testConfig, wrapperWith } from './TestWrapper';

/** The config a component under the wrapper sees. */
const useConfig = () => useZephyrexConfig().config;

describe('TestWrapper', () => {
  it('renders its children under the test config', () => {
    const { result } = renderHook(useConfig, { wrapper: TestWrapper });
    expect(result.current.app.name).toBe('Test App');
    expect(result.current.app.defaultTheme).toBe('dark');
    expect(result.current.server.baseUrl).toBe('http://localhost:1996');
    expect(result.current.auth?.privateRoutes).toEqual(['/team']);
  });

  it('renders the children themselves', () => {
    render(
      <TestWrapper>
        <p>inside</p>
      </TestWrapper>,
    );
    expect(screen.getByText('inside')).toBeInTheDocument();
  });

  it('merges server and app one level deep, so an override keeps the defaults beside it', () => {
    const { result } = renderHook(useConfig, {
      wrapper: wrapperWith({ server: { baseUrl: 'http://api.test' }, app: { name: 'Other' } }),
    });
    expect(result.current.server.baseUrl).toBe('http://api.test');
    expect(result.current.app.name).toBe('Other');
    expect(result.current.app.defaultTheme).toBe(testConfig.app.defaultTheme);
  });

  it('replaces any other section whole', () => {
    const { result } = renderHook(useConfig, { wrapper: wrapperWith({ auth: { privateRoutes: [] } }) });
    expect(result.current.auth?.privateRoutes).toEqual([]);
  });

  it('gives every render a request cache of its own, with no deduping', () => {
    const first = renderHook(() => useSWRConfig(), { wrapper: TestWrapper });
    const second = renderHook(() => useSWRConfig(), { wrapper: TestWrapper });
    expect(first.result.current.cache).not.toBe(second.result.current.cache);
    expect(first.result.current.dedupingInterval).toBe(0);
  });
});
