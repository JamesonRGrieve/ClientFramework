// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useTypedSWR } from './useTypedSWR';
import { TestWrapper } from '@/testing/TestWrapper';

const KEY = '/v1/typed-swr-test';

describe('useTypedSWR', () => {
  it('answers with what the read resolves to', async () => {
    const read = vi.fn(async () => Promise.resolve({ name: 'Ada' }));
    const { result } = renderHook(() => ({ data: useTypedSWR(KEY, read).data }), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(result.current.data).toEqual({ name: 'Ada' });
    });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('reports what the read throws as the error', async () => {
    const read = vi.fn(async () => Promise.reject(new Error('refused')));
    const { result } = renderHook(() => ({ error: useTypedSWR(`${KEY}/refused`, read).error }), { wrapper: TestWrapper });
    await waitFor(() => {
      expect(result.current.error?.message).toBe('refused');
    });
  });

  it('asks nothing while the key is null', () => {
    const read = vi.fn(async () => Promise.resolve(1));
    const { result } = renderHook(() => ({ data: useTypedSWR(null, read).data }), { wrapper: TestWrapper });
    expect(result.current.data).toBeUndefined();
    expect(read).not.toHaveBeenCalled();
  });

  it('passes swr its options', async () => {
    const read = vi.fn(async () => Promise.resolve('fresh'));
    const kept = { fallbackData: 'kept' };
    const { result } = renderHook(() => ({ data: useTypedSWR(`${KEY}/kept`, read, kept).data }), { wrapper: TestWrapper });
    expect(result.current.data).toBe('kept');
    await waitFor(() => {
      expect(result.current.data).toBe('fresh');
    });
  });
});
