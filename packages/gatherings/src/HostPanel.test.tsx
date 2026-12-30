// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { rowOf } from 'zephyrex/testing/msw';
import { gatheringsFixture, PEOPLE } from './gatherings.mocks';
import { HostPanel, nameOf } from './HostPanel';
import { renderGatherings } from './testing.mocks';

const PICNIC = 'g-picnic';

describe('HostPanel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('names a guest the app no longer knows plainly', () => {
    expect(nameOf(PEOPLE, 'u-ada')).toBe('Ada');
    expect(nameOf(PEOPLE, 'u-gone')).toBe('Someone you can no longer see');
  });

  it('says when no one is invited, and offers everyone the app knows', () => {
    const picnic = { ...rowOf(gatheringsFixture().gatherings, PICNIC), guests: [], proposals: [] };
    const view = renderGatherings(<HostPanel gathering={picnic} people={PEOPLE} ended={false} onChanged={vi.fn()} />);
    expect(view.getByText('No one is invited yet.')).toBeInTheDocument();
    expect(view.getByRole('group', { name: 'Invite more' })).toHaveTextContent('AdaBoCy');
    expect(view.getByRole('button', { name: 'Invite' })).toBeDisabled();
  });

  it('declines a proposed time, handing the gathering on as it now stands', async () => {
    const store = gatheringsFixture();
    const onChanged = vi.fn();
    const user = userEvent.setup();
    const view = renderGatherings(
      <HostPanel gathering={rowOf(store.gatherings, PICNIC)} people={PEOPLE} ended={false} onChanged={onChanged} />,
      store,
    );
    await user.click(view.getByRole('button', { name: 'Decline' }));
    await vi.waitFor(() => {
      expect(rowOf(rowOf(store.gatherings, PICNIC).proposals, 'p-1').status).toBe('declined');
    });
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ id: PICNIC }));
  });

  it('only shows who answered what once it is over or called off', () => {
    const view = renderGatherings(
      <HostPanel gathering={rowOf(gatheringsFixture().gatherings, PICNIC)} people={PEOPLE} ended onChanged={vi.fn()} />,
    );
    expect(view.getByRole('list', { name: 'Guests' })).toBeInTheDocument();
    expect(view.queryByRole('button', { name: /^Uninvite/ })).not.toBeInTheDocument();
    expect(view.queryByRole('button', { name: 'Accept this time' })).not.toBeInTheDocument();
    expect(view.queryByRole('button', { name: 'Call it off' })).not.toBeInTheDocument();
  });
});
