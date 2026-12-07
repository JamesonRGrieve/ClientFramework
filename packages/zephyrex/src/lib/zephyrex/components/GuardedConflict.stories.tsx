// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { fn } from 'storybook/test';
import { GuardedConflict, type GuardedConflictProps } from './GuardedConflict';

interface Team {
  name: string;
  description: string | null;
  visibility: string;
  updated_at: string;
}

const theirs: Team = {
  name: 'Platform',
  description: 'Runs the build fleet',
  visibility: 'members',
  updated_at: '2026-10-03T18:00:00.000001',
};

/** A guarded save that was refused: resolving lands, as the next try would. */
const refused = (mine: Partial<Team>): GuardedConflictProps<Team>['action'] => ({
  conflict: { mine, theirs },
  resolve: fn(async () => Promise.resolve(true)),
  discard: fn(),
});

const meta: Meta<typeof GuardedConflict<Team>> = {
  title: 'Zephyrex/GuardedConflict',
  component: GuardedConflict<Team>,
  args: { onResolve: fn() },
};
export default meta;

type Story = StoryObj<typeof GuardedConflict<Team>>;

export const Default: Story = {
  args: {
    action: refused({ name: 'Platform team' }),
    fields: [{ key: 'name', label: 'Name' }],
  },
};

export const ManyFields: Story = {
  args: {
    action: refused({ name: 'Platform team', description: null, visibility: 'public' }),
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'description', label: 'Description' },
      { key: 'visibility', label: 'Visibility' },
    ],
  },
};
