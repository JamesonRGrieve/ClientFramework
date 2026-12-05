// SPDX-License-Identifier: AGPL-3.0-or-later
import { Controls, Description, Primary, Stories, Subtitle, Title } from '@storybook/addon-docs/blocks';
import { mswLoader } from 'msw-storybook-addon/csf3';
import React from 'react';
import { TooltipProvider } from '../packages/zephyrex/src/components/ui/tooltip';
import './storybook.css';

const preview = {
  parameters: {
    actions: { argTypesRegex: '^on[A-Z].*' },
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/ } },
    docs: {
      page: () => (
        <>
          <Title />
          <Subtitle />
          <Description />
          <Primary />
          <Controls />
          <Stories />
        </>
      ),
    },
    nextjs: {
      appDirectory: true, // Set to true if your project uses the app directory
    },
  },
  // A loader, not a parameter: Storybook runs preview-level loaders before each story. The addon's
  // default worker starts quietly and lets requests no story mocks through to the network.
  loaders: [mswLoader()],
  // The providers ZephyrexApp puts around every page, so a story sees the tree it renders in. Without
  // TooltipProvider any story holding a Tooltip fails ("`Tooltip` must be used within `TooltipProvider`").
  decorators: [
    (Story: React.ComponentType) => (
      <TooltipProvider>
        <Story />
      </TooltipProvider>
    ),
  ],
};

export default preview;
