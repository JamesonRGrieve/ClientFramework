// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { notifySessionChanged } from '../../../sessionSignal';
import { forgetDeletion, rememberDeletion, useDeletionNotice } from './deletionNotice';
import { withSession, withoutSession } from '@/testing/session';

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

  it('stays up signed out, and is never shown to another session', () => {
    const { result } = renderHook(() => useDeletionNotice());
    act(() => {
      rememberDeletion(KEPT);
    });
    // Deleting the account ends its session.
    const signIn = withoutSession();
    act(() => {
      notifySessionChanged();
    });
    expect(result.current).toEqual(KEPT);
    signIn();
    const signOut = withSession('csrf-next');
    act(() => {
      notifySessionChanged();
    });
    expect(result.current).toBeNull();
    signOut();
    withSession();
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
