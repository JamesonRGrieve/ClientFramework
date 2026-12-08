// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { LanguagePicker } from './language-picker';

function Language({ initial }: { initial: string | null }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <div className='grid max-w-sm gap-2'>
      <span id='language' className='text-sm font-medium'>
        Language
      </span>
      <LanguagePicker value={value} onChange={setValue} labelledBy='language' locale='en' />
      <p className='text-sm text-muted-foreground'>
        Stored: <code>{value ?? 'null'}</code>
      </p>
    </div>
  );
}

const meta: Meta<typeof LanguagePicker> = {
  title: 'UI/LanguagePicker',
  component: LanguagePicker,
  parameters: { layout: 'padded' },
};
export default meta;

type Story = StoryObj<typeof LanguagePicker>;

/** Nothing chosen: search by name or tag. */
export const Empty: Story = {
  render: () => <Language initial={null} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('combobox', { name: 'Language' }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.type(body.getByPlaceholderText('Search languages'), 'canadian fr');
    await userEvent.click(body.getByRole('option', { name: /Canadian French/ }));
    await expect(canvas.getByText('fr-CA')).toBeInTheDocument();
  },
};

/** A regional form chosen. */
export const Chosen: Story = { render: () => <Language initial='en-CA' /> };

/** A value stored before the server checked tags: shown as it is, still selectable. */
export const OlderValue: Story = { render: () => <Language initial='English_Canada' /> };

/** Found by its own name: someone who can't read the page's language types "Deutsch". */
export const OwnName: Story = {
  render: () => <Language initial={null} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('combobox', { name: 'Language' }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.type(body.getByPlaceholderText('Search languages'), 'deutsch');
    await userEvent.click(body.getByRole('option', { name: /Deutsch \(German\)/ }));
    await expect(canvas.getByText('de')).toBeInTheDocument();
  },
};
