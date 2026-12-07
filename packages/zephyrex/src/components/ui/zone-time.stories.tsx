// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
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

/** No zone chosen yet: nothing. */
export const NoZone: Story = { args: { zone: null } };
