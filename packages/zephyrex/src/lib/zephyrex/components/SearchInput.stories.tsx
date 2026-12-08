// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { SearchInput } from './SearchInput';

const PLACEHOLDER = 'Search people';
const CLEAR = 'Clear search';

const meta: Meta<typeof SearchInput> = {
  title: 'zephyrex/SearchInput',
  component: SearchInput,
  parameters: { layout: 'padded' },
  args: { onSearch: fn(), onClear: fn(), placeholder: PLACEHOLDER },
  decorators: [
    (Story) => (
      <div className='max-w-sm'>
        <Story />
      </div>
    ),
  ],
};
export default meta;

type Story = StoryObj<typeof SearchInput>;

/** Nothing typed: the placeholder, and no clear button. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByPlaceholderText(PLACEHOLDER)).toHaveValue('');
    await expect(canvas.queryByRole('button', { name: CLEAR })).not.toBeInTheDocument();
  },
};

/** Typing searches once, after the pause, with the whole query. */
export const Typed: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByPlaceholderText(PLACEHOLDER), 'ada');
    await waitFor(() => expect(args.onSearch).toHaveBeenLastCalledWith('ada'));
    await expect(args.onSearch).toHaveBeenCalledTimes(1);
  },
};

/** Clearing empties the box and searches for nothing at once. */
export const Cleared: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByPlaceholderText(PLACEHOLDER), 'lovelace');
    await userEvent.click(canvas.getByRole('button', { name: CLEAR }));
    await expect(canvas.getByPlaceholderText(PLACEHOLDER)).toHaveValue('');
    await expect(args.onSearch).toHaveBeenLastCalledWith('');
    await expect(args.onClear).toHaveBeenCalledTimes(1);
  },
};

/** A long query stays inside the box, clear of the icons at either end. */
export const LongQuery: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByPlaceholderText(PLACEHOLDER);
    await userEvent.type(box, 'Augusta Ada King, Countess of Lovelace, née Byron');
    await expect(box.scrollWidth).toBeGreaterThan(box.clientWidth);
    await expect(canvas.getByRole('button', { name: CLEAR })).toBeInTheDocument();
  },
};
