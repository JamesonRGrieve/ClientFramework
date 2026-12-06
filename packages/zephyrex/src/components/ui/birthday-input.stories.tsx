// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { BirthdayInput, birthdayText } from './birthday-input';

function Born({ initial }: { initial: string }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <div className='grid max-w-md gap-2'>
      <span id='born' className='text-sm font-medium'>
        Born
      </span>
      <BirthdayInput value={value} onChange={setValue} labelledBy='born' locale='en-GB' />
      <p className='text-sm text-muted-foreground'>
        Stored: <code>{value === '' ? '(nothing yet)' : value}</code> · {birthdayText(value, 'en-GB')}
      </p>
    </div>
  );
}

const meta: Meta<typeof BirthdayInput> = {
  title: 'UI/BirthdayInput',
  component: BirthdayInput,
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof BirthdayInput>;

/** Nothing recorded: choosing a month and a day stores --MM-DD; a year makes it YYYY-MM-DD. */
export const Empty: Story = {
  render: () => <Born initial='' />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(canvas.getByLabelText('Month'), 'March');
    await userEvent.type(canvas.getByLabelText('Day'), '14');
    await expect(canvas.getByText('--03-14')).toBeInTheDocument();
  },
};

/** The day and month known, not the year. */
export const WithoutYear: Story = { render: () => <Born initial='--07-02' /> };

/** A full date of birth. */
export const WithYear: Story = { render: () => <Born initial='1987-11-23' /> };
