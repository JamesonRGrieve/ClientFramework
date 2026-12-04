// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Meta, StoryObj } from '@storybook/nextjs';
import { LoadingPage } from './loading-page';

const meta: Meta<typeof LoadingPage> = {
  title: 'UI/LoadingPage',
  component: LoadingPage,
  tags: ['autodocs'],
  args: { title: 'Plans', description: 'What you have planned together.' },
};

export default meta;
type Story = StoryObj<typeof LoadingPage>;

/** The page's header in place over loading rows. */
export const Default: Story = {};
