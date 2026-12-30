// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { fn } from 'storybook/test';
import { rowOf } from 'zephyrex/testing/msw';
import { gatheringsFixture, PEOPLE } from './gatherings.mocks';
import { GatheringForm } from './GatheringForm';

const meta: Meta<typeof GatheringForm> = {
  title: 'gatherings/GatheringForm',
  component: GatheringForm,
  args: { submitLabel: 'Make the gathering', onSubmit: fn(async () => Promise.resolve()) },
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof GatheringForm>;

/** A new gathering, with people to invite. */
export const New: Story = { args: { people: PEOPLE } };

/** Changing a gathering's details. */
export const Changing: Story = {
  args: { initial: rowOf(gatheringsFixture().gatherings, 'g-picnic'), submitLabel: 'Save the details' },
};
