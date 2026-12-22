// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { forgetDeletion, rememberDeletion, useDeletionNotice } from './deletionNotice';

const KEPT = { billing: '2033-12-31T00:00:00Z', audit: 'forever' } as const;

describe('deletionNotice', () => {
  afterEach(() => {
    forgetDeletion();
  });

  it('holds nothing until this tab deletes its account', () => {
    const { result } = renderHook(() => useDeletionNotice());
    expect(result.current).toBeNull();
  });

  it('tells every reader what was kept, and a reader mounted afterwards too', () => {
    const first = renderHook(() => useDeletionNotice());
    act(() => {
      rememberDeletion(KEPT);
    });
    expect(first.result.current).toEqual(KEPT);
    // A page mounted again after the session ended reads the same outcome.
    first.unmount();
    const again = renderHook(() => useDeletionNotice());
    expect(again.result.current).toEqual(KEPT);
  });

  it('lets it go when told to', () => {
    const { result } = renderHook(() => useDeletionNotice());
    act(() => {
      rememberDeletion({});
    });
    expect(result.current).toEqual({});
    act(() => {
      forgetDeletion();
    });
    expect(result.current).toBeNull();
  });
});
