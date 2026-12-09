// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { TimeInput, type TimeInputProps, timeText } from './time-input';

const HOURS = 'Hours';
const MINUTES = 'Minutes';

function Starts({ initial, ...props }: Omit<TimeInputProps, 'value' | 'onChange'> & { initial: string }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <div className='grid max-w-xs gap-2'>
      <span id='starts' className='text-sm font-medium'>
        Starts at
      </span>
      <TimeInput {...props} value={value} onChange={setValue} labelledBy='starts' />
      <p className='text-sm text-muted-foreground'>
        Stored: <code>{value === '' ? '(nothing yet)' : value}</code> · {timeText(value, props.hour12)}
      </p>
    </div>
  );
}

const meta: Meta<typeof Starts> = {
  title: 'UI/TimeInput',
  component: Starts,
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof Starts>;

/** The 24-hour clock: 00 to 23, no am or pm. */
export const TwentyFourHour: Story = {
  args: { initial: '14:05' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('spinbutton', { name: HOURS }));
    await userEvent.keyboard('{ArrowUp}');
    await expect(canvas.getByRole('spinbutton', { name: HOURS })).toHaveAttribute('aria-valuetext', '15:05');
  },
};

/** The 12-hour clock the app chose, whatever the browser's locale. */
export const TwelveHour: Story = {
  args: { initial: '14:05', hour12: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('spinbutton', { name: HOURS })).toHaveAttribute('aria-valuetext', '2:05 pm');
    await userEvent.click(canvas.getByRole('spinbutton', { name: 'AM or PM' }));
    await userEvent.keyboard('a');
    await expect(canvas.getByText('02:05')).toBeInTheDocument();
  },
};

/** Minutes that step by 5 with the arrow keys; a typed minute is kept as typed. */
export const FiveMinuteStep: Story = {
  args: { initial: '09:02', minuteStep: 5 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('spinbutton', { name: MINUTES }));
    await userEvent.keyboard('{ArrowUp}');
    await expect(canvas.getByRole('spinbutton', { name: MINUTES })).toHaveTextContent('05');
  },
};

/** No time yet: each part shows dashes until it is filled. */
export const Empty: Story = {
  args: { initial: '', hour12: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('spinbutton', { name: HOURS }));
    await userEvent.keyboard('930a');
    await expect(canvas.getByText('09:30')).toBeInTheDocument();
  },
};

/** Shown but not changeable. */
export const Disabled: Story = {
  args: { initial: '07:45', disabled: true },
};
