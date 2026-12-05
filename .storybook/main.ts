// SPDX-License-Identifier: AGPL-3.0-or-later
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StorybookConfig } from '@storybook/nextjs';

// Storybook 10 loads this file as ESM, which has no __dirname.
const here = path.dirname(fileURLToPath(import.meta.url));

// The coverage addon instruments every story's sources with istanbul, which only a
// `test-storybook --coverage` run reads; ask for it with STORYBOOK_COVERAGE=1.
const coverage = process.env.STORYBOOK_COVERAGE === '1' ? ['@storybook/addon-coverage'] : [];

const config: StorybookConfig = {
  // The workspace's Storybook: every package's stories in one catalogue.
  stories: ['../packages/*/src/**/*.stories.@(js|jsx|mjs|ts|tsx|mdx)'],
  // Storybook 9+ ships actions, controls, viewport and interactions in core.
  addons: ['@storybook/addon-links', '@storybook/addon-docs', '@storybook/addon-a11y', ...coverage, 'msw-storybook-addon'],
  framework: {
    name: '@storybook/nextjs',
    options: {},
  },
  // Autodocs follow the `autodocs` tag, Storybook's default since 9.
  docs: { defaultName: 'Documentation' },
  // ./public holds msw's generated mockServiceWorker.js, kept out of the template app's public/ so
  // production never serves the mock worker.
  staticDirs: ['./public'],
  // `@` is the zephyrex library's src/, the only package that uses it; the extension packages
  // import relatively, and reach zephyrex through its published exports like any consumer.
  webpackFinal: async (webpackConfig) => {
    if (webpackConfig.resolve) {
      // Ours go first: webpack takes the first alias that matches, and @storybook/nextjs adds a bare
      // `next` alias (to Next's package dir) that would otherwise swallow both `next/...` keys below.
      webpackConfig.resolve.alias = {
        '@': path.resolve(here, '../packages/zephyrex/src'),
        // @storybook/nextjs 10.6.1 mocks only the bare 'next/navigation'; our code imports it as
        // 'next/navigation.js' (Next has no exports map), so that spelling needs the same mock. Drop
        // this once the framework aliases the .js spelling too.
        'next/navigation.js$': '@storybook/nextjs/navigation.mock',
        // Only the framework's app-router decorator imports this specifier; see redirect-boundary.tsx.
        'next/dist/client/components/redirect-boundary.js$': path.resolve(here, 'redirect-boundary.tsx'),
        ...webpackConfig.resolve.alias,
      };
    }
    return webpackConfig;
  },
};
export default config;
