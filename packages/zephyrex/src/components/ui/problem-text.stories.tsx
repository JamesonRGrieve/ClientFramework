// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { expect, within } from 'storybook/test';
import { ProblemText } from './problem-text';

const meta: Meta<typeof ProblemText> = {
  title: 'UI/ProblemText',
  component: ProblemText,
  tags: ['autodocs'],
  args: { children: 'That email is already invited.' },
};

export default meta;
type Story = StoryObj<typeof ProblemText>;

/** A problem, announced as an alert beside what it is about. */
export const Shown: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent('That email is already invited.');
  },
};

/** An outcome, in the status tone: announced politely, without the destructive colour. */
export const Status: Story = {
  args: { children: 'Invitation sent.', tone: 'status' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('status')).toHaveTextContent('Invitation sent.');
  },
};

/** No problem: nothing is rendered, so it can sit in place unconditionally. */
export const Nothing: Story = {
  args: { children: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('alert')).toBeNull();
  },
};
