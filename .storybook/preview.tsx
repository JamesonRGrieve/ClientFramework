// SPDX-License-Identifier: AGPL-3.0-or-later
import type { mswLoader as MswLoader } from 'msw-storybook-addon/csf3';
import React from 'react';
import { TooltipProvider } from '../packages/zephyrex/src/components/ui/tooltip';
import './storybook.css';

type MswStoryLoader = ReturnType<typeof MswLoader>;

let msw: Promise<MswStoryLoader> | undefined;

async function loadMsw(): Promise<MswStoryLoader> {
  const { mswLoader } = await import('msw-storybook-addon/csf3');
  return mswLoader();
}

/**
 * msw-storybook-addon's loader, imported the first time a story loads rather than with the preview,
 * so importing this module (preview.test.ts) does not pull in msw. A cold `import('./preview')` took
 * over 30 s on a loaded runner when it did (zcui-b22).
 */
async function mswStoryLoader(context: Parameters<MswStoryLoader>[0]): ReturnType<MswStoryLoader> {
  msw ??= loadMsw();
  const load = await msw;
  return load(context);
}

const preview = {
  parameters: {
    actions: { argTypesRegex: '^on[A-Z].*' },
    controls: { matchers: { color: /(background|color)$/i, date: /Date$/ } },
    // No docs.page: Storybook's own DocsPage is Title, Subtitle, Description, Primary, Controls and
    // Stories, the page this file used to spell out (and import addon-docs' blocks for).
    nextjs: {
      appDirectory: true, // Set to true if your project uses the app directory
    },
  },
  // A loader, not a parameter: Storybook runs preview-level loaders before each story. The addon's
  // default worker starts quietly and lets requests no story mocks through to the network.
  loaders: [mswStoryLoader],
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
