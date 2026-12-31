// SPDX-License-Identifier: AGPL-3.0-or-later
import { PROMPT_PAGE } from '@zephyrex/ai-prompts';
import type { ZephyrexClientExtension } from 'zephyrex';
import { aiChainsExtension as registered } from 'zephyrex/extensions';
import { ChainPage } from './ChainPage';
import { ChainsPage } from './ChainsPage';
import { PromptWebhooksSlot } from './ChainWebhooks';
import { CHAINS_PATH } from './routes';

/** The AI chains client extension with its pages and menu entry, for an app's `extensions`. */
export const aiChainsExtension: ZephyrexClientExtension = {
  ...registered,
  privateRoutes: [CHAINS_PATH],
  pages: [
    { path: CHAINS_PATH, component: ChainsPage },
    { path: `${CHAINS_PATH}/:chainId`, component: ChainPage },
  ],
  navItems: [{ title: 'Chains', url: CHAINS_PATH }],
  // A prompt's own page lists the webhooks that ask it (a chain's page has its own card).
  pageSlots: { [PROMPT_PAGE]: [{ position: 'after', component: PromptWebhooksSlot }] },
};
