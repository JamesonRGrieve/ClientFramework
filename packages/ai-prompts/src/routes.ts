// SPDX-License-Identifier: AGPL-3.0-or-later
/** Where the prompt pages mount in the app (the extension's routes and links). */
export const PROMPTS_PATH = '/prompts';

/** The name a prompt's page takes injected content under (an extension's `pageSlots`), handed `{ promptId }`. */
export const PROMPT_PAGE = 'prompt';

export const promptPagePath = (promptId: string): string => `${PROMPTS_PATH}/${encodeURIComponent(promptId)}`;
