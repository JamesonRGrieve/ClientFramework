// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, type Mock, vi } from 'vitest';
import type { Conflict } from '../useGuardedSave';
import type { ConflictField } from './ConflictPanel';
import { GuardedConflict } from './GuardedConflict';

interface Team {
  name: string;
  updated_at: string;
}

const THEIRS: Team = { name: 'Platform', updated_at: '2026-10-03T18:00:00.000001' };
const FIELDS: readonly ConflictField<Team>[] = [{ key: 'name', label: 'Name' }];

/** A guarded write's conflict, with its resolve and discard recorded. */
interface Action {
  conflict: Conflict<Team> | null;
  resolve: Mock<(merged: Partial<Team>) => Promise<boolean>>;
  discard: Mock<() => void>;
}

const action = (conflict: Conflict<Team> | null): Action => ({
  conflict,
  resolve: vi.fn<(merged: Partial<Team>) => Promise<boolean>>(async () => Promise.resolve(true)),
  discard: vi.fn<() => void>(),
});

describe('GuardedConflict', () => {
  it('shows nothing while the write is not refused', () => {
    const { container } = render(<GuardedConflict<Team> action={action(null)} onResolve={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('hands the resolving write, made with the merged changes, to onResolve', async () => {
    const save = action({ mine: { name: 'Platform team' }, theirs: THEIRS });
    const onResolve = vi.fn();
    render(<GuardedConflict<Team> action={save} fields={FIELDS} onResolve={onResolve} />);
    await userEvent.click(screen.getByRole('button', { name: 'Save merged' }));
    expect(save.resolve).toHaveBeenCalledWith({ name: 'Platform team' });
    expect(onResolve).toHaveBeenCalledTimes(1);
    await expect(onResolve.mock.calls[0]?.[0]).resolves.toBe(true);
  });

  it('labels the resolving button with applyLabel when there are no fields, and discards on request', async () => {
    const remove = action({ mine: {}, theirs: THEIRS });
    render(<GuardedConflict<Team> action={remove} applyLabel='Delete anyway' onResolve={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Delete anyway' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Discard my changes' }));
    expect(remove.discard).toHaveBeenCalledTimes(1);
  });
});
