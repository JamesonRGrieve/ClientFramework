// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { expect, within } from 'storybook/test';
import { ZoneTime } from './zone-time';

const meta: Meta<typeof ZoneTime> = {
  title: 'UI/ZoneTime',
  component: ZoneTime,
  parameters: { layout: 'padded' },
  args: { zone: 'Europe/Paris' },
};
export default meta;

type Story = StoryObj<typeof ZoneTime>;

/** Beside a chosen zone, as a profile's time zone field shows it. */
export const BesideAZone: Story = {
  render: (args) => (
    <p className='flex items-baseline gap-2 text-sm'>
      <span>{args.zone}</span>
      <ZoneTime {...args} />
    </p>
  ),
};

/**
 * No zone chosen yet: the component renders nothing. The labelled frame is the story's own, so the
 * page says what the case is; the play checks that nothing was rendered inside it.
 */
export const NoZone: Story = {
  args: { zone: null },
  render: (args) => (
    <figure className='grid gap-2 rounded-md border border-dashed p-3 text-sm'>
      <figcaption className='text-muted-foreground'>No zone chosen: renders nothing</figcaption>
      <div data-testid='zone-time'>
        <ZoneTime {...args} />
      </div>
    </figure>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('zone-time')).toBeEmptyDOMElement();
  },
};
