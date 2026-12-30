// SPDX-License-Identifier: AGPL-3.0-or-later
/** Where the chain pages mount in the app (the extension's routes and links). */
export const CHAINS_PATH = '/chains';

/** The name a chain's page takes injected content under (an extension's `pageSlots`), handed `{ chainId }`. */
export const CHAIN_PAGE = 'chain';

export const chainPagePath = (chainId: string): string => `${CHAINS_PATH}/${encodeURIComponent(chainId)}`;
