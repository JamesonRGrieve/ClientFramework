// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { type SizeField, type SizeKey, SizeKeyInput } from './size-key-input';

/** A sizes section's fields as the server sends them, with the caller marking the numeric ones. */
const FIELDS: readonly SizeField[] = [
  { label: 'Ring', units: ['US', 'UK', 'EU'], numeric: true },
  { label: 'Shoe', units: ['US', 'UK', 'EU'], numeric: true },
  { label: 'Shirt', units: ['XS', 'S', 'M', 'L', 'XL'] },
];

function Size({ initial }: { initial: SizeKey }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <div className='grid max-w-md gap-3'>
      <SizeKeyInput fields={FIELDS} value={value} onChange={setValue} />
      <p className='text-sm text-muted-foreground'>
        Stored: <code>{JSON.stringify(value)}</code>
      </p>
    </div>
  );
}

const meta: Meta<typeof SizeKeyInput> = {
  title: 'UI/SizeKeyInput',
  component: SizeKeyInput,
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof SizeKeyInput>;

/** A new size: a chip names it and picks its unit. */
export const New: Story = {
  render: () => <Size initial={{ label: '', value: '', unit: '' }} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('radio', { name: 'Shoe' }));
    await expect(canvas.getByLabelText('Unit')).toHaveValue('US');
  },
};

/** A size of a kind the server doesn't list: label and unit typed freely. */
export const OwnLabel: Story = { render: () => <Size initial={{ label: 'Hat', value: '57', unit: 'cm' }} /> };
