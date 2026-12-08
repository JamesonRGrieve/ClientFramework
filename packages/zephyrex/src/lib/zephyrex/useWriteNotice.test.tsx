// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, type RenderHookResult, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, StaleWriteError } from './client';
import { type GuardedSave, useGuardedSave } from './useGuardedSave';
import { type WriteNotice, useWriteNotice } from './useWriteNotice';

interface Agent {
  id: string;
  name: string;
  updated_at: string;
}

const AGENT: Agent = { id: 'a1', name: 'Scout', updated_at: '2026-10-03T18:00:00.000001' };
const AgentSchema = z.object({ id: z.string(), name: z.string(), updated_at: z.string() });
const SAVED = 'Saved.';
const FAILURE = 'The agent could not be saved.';
const HTTP_CONFLICT = 409;
const TAKEN = 'Name is taken';

/** A guarded save and the notice that reports it, as a page holds them. */
const page = (
  write: (seen: Agent, changes: Partial<Agent>) => Promise<unknown>,
): RenderHookResult<{ save: GuardedSave<Agent>; notice: WriteNotice }, unknown> =>
  renderHook(() => ({ save: useGuardedSave(write, AgentSchema), notice: useWriteNotice() }));

describe('useWriteNotice', () => {
  it('starts silent', () => {
    const { result } = renderHook(() => useWriteNotice());
    expect(result.current.notice).toEqual({ children: null, tone: 'alert' });
  });

  it('shows a landed write as a status', async () => {
    const { result } = page(async () => Promise.resolve());
    await act(async () => result.current.notice.settle(result.current.save.save(AGENT, { name: 'Ranger' }), SAVED, FAILURE));
    expect(result.current.notice.notice).toEqual({ children: SAVED, tone: 'status' });
  });

  it('calls landed when it is a function, and shows nothing', async () => {
    const landed = vi.fn();
    const { result } = page(async () => Promise.resolve());
    act(() => {
      result.current.notice.say('An earlier problem');
    });
    await act(async () => result.current.notice.settle(result.current.save.save(AGENT, {}), landed, FAILURE));
    expect(landed).toHaveBeenCalledTimes(1);
    expect(result.current.notice.notice.children).toBeNull();
  });

  it('clears the notice when the write is refused as stale, leaving it to the conflict panel', async () => {
    const stale = new StaleWriteError(JSON.stringify({ detail: 'Precondition failed', current: AGENT }));
    const { result } = page(async () => Promise.reject(stale));
    act(() => {
      result.current.notice.say('An earlier problem');
    });
    await act(async () => result.current.notice.settle(result.current.save.save(AGENT, { name: 'Ranger' }), SAVED, FAILURE));
    expect(result.current.save.conflict).not.toBeNull();
    expect(result.current.notice.notice.children).toBeNull();
  });

  it("shows a failed write's message as an alert", async () => {
    const { result } = page(async () => Promise.reject(new Error(TAKEN)));
    await act(async () => result.current.notice.settle(result.current.save.save(AGENT, { name: 'Ranger' }), SAVED, FAILURE));
    expect(result.current.notice.notice).toEqual({ children: TAKEN, tone: 'alert' });
  });

  it('puts the fields a refused write names beside them, and clears them on the next write', async () => {
    const clash = new ApiError(
      HTTP_CONFLICT,
      JSON.stringify({ detail: { message: TAKEN, code: 'conflict', fields: ['name'] } }),
    );
    const writes = vi.fn<() => Promise<unknown>>().mockRejectedValueOnce(clash).mockResolvedValueOnce(undefined);
    const { result } = page(writes);
    await act(async () => result.current.notice.settle(result.current.save.save(AGENT, { name: 'Ranger' }), SAVED, FAILURE));
    expect(result.current.notice.notice).toEqual({ children: TAKEN, tone: 'alert' });
    expect(result.current.notice.fields).toEqual({ name: 'Already in use' });
    await act(async () => result.current.notice.settle(result.current.save.save(AGENT, { name: 'Rover' }), SAVED, FAILURE));
    expect(result.current.notice.fields).toEqual({});
  });

  it('says a row others still refer to is still in use', async () => {
    const inUse = new ApiError(
      HTTP_CONFLICT,
      JSON.stringify({ detail: { message: 'FK violation on agent', code: 'still_referenced' } }),
    );
    const { result } = renderHook(() => useWriteNotice());
    await act(async () => result.current.settle(Promise.reject(inUse), SAVED, FAILURE));
    expect(result.current.notice).toEqual({
      children: 'This is still in use elsewhere, so it can’t be deleted.',
      tone: 'alert',
    });
    expect(result.current.fields).toEqual({});
  });

  it('says nothing of a write its caller cancelled', async () => {
    const cancelled = new AbortController();
    cancelled.abort();
    const { result } = renderHook(() => useWriteNotice());
    await act(async () => result.current.settle(Promise.reject(cancelled.signal.reason), SAVED, FAILURE));
    expect(result.current.notice).toEqual({ children: null, tone: 'alert' });
  });

  it('falls back to the failure text when the error says nothing', async () => {
    const { result } = renderHook(() => useWriteNotice());
    await act(async () => result.current.settle(Promise.reject(new Error('')), SAVED, FAILURE));
    expect(result.current.notice).toEqual({ children: FAILURE, tone: 'alert' });
  });

  it('keeps say, clear and settle the same across renders', () => {
    const { result, rerender } = renderHook(() => useWriteNotice());
    const first = result.current;
    rerender();
    expect(result.current.say).toBe(first.say);
    expect(result.current.clear).toBe(first.clear);
    expect(result.current.settle).toBe(first.settle);
  });
});
