// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback } from 'react';
import type { SWRResponse } from 'swr';
import { type GuardedSave, recordApi, useClient, useGuardedSave, useList, type ZephyrexClient } from 'zephyrex';
import { z } from 'zod';

export const CHAIN_WEBHOOK_ENDPOINT = '/v1/chain-webhook';

const optionalText = z.string().nullable().optional();

/**
 * A webhook: another program starts one chain, or answers one prompt, by a call signed with its secret.
 * It is its owner's alone, and what it starts never changes. Its secret is never returned: a new one is
 * shown once, and the old one stops working. A call runs as the owner, with what the owner may do then.
 */
export const ChainWebhookSchema = z.object({
  id: z.string(),
  user_id: optionalText,
  chain_id: optionalText,
  prompt_id: optionalText,
  /** What calls it, for its owner. */
  name: optionalText,
  enabled: z.boolean(),
  /** Set by the server: when a call last started something, and how many have. */
  last_fired_at: optionalText,
  fire_count: z.number().int(),
  /** The row's version, sent back verbatim as If-Match on every change. */
  created_at: optionalText,
  updated_at: optionalText,
});
export type ChainWebhook = z.infer<typeof ChainWebhookSchema>;

/** What a webhook starts: one chain, or one prompt. */
export interface WebhookTarget {
  kind: 'chain' | 'prompt';
  id: string;
}

/** A webhook's new signing secret, shown once, and the headers a caller signs with. */
const ChainWebhookSecretSchema = z.object({
  webhook_id: z.string(),
  secret: z.string(),
  timestamp_header: z.string(),
  signature_header: z.string(),
});
export type ChainWebhookSecret = z.infer<typeof ChainWebhookSecretSchema>;

/** A webhook's fields as its owner sets them (a type, not an interface: a record write sends it as JSON). */
export type ChainWebhookFields = { name: string | null; enabled: boolean };

/** The field naming what a webhook starts. */
const targetOf = (target: WebhookTarget): { chain_id: string } | { prompt_id: string } =>
  target.kind === 'chain' ? { chain_id: target.id } : { prompt_id: target.id };

/** A webhook is made naming its chain or prompt; a change sends only its name or whether it is on. */
const webhookRecords = recordApi<
  ChainWebhook,
  ChainWebhookFields & { chain_id?: string; prompt_id?: string },
  Partial<ChainWebhookFields>
>({
  endpoint: CHAIN_WEBHOOK_ENDPOINT,
  resource: 'chain_webhook',
  schema: ChainWebhookSchema,
});

const path = (id: string): string => `${CHAIN_WEBHOOK_ENDPOINT}/${encodeURIComponent(id)}`;

/** Where another program sends its signed call (on the server, under its address). */
export const fireWebhookPath = (id: string): string => `${path(id)}/fire`;

/** The user's webhooks that start `target`. */
export function useChainWebhooks(target: WebhookTarget): SWRResponse<ChainWebhook[], Error, undefined> {
  return useList(CHAIN_WEBHOOK_ENDPOINT, 'chain_webhooks', ChainWebhookSchema, {
    params: targetOf(target),
  });
}

/** Makes a webhook that starts `target`; resolves to what the server stored. It has no secret until given one. */
export async function createChainWebhook(
  client: ZephyrexClient,
  target: WebhookTarget,
  fields: ChainWebhookFields,
): Promise<ChainWebhook> {
  return webhookRecords.create(client, { ...fields, ...targetOf(target) });
}

/** A new signing secret for a webhook of the user's, shown once; the old one stops working. */
export async function newChainWebhookSecret(client: ZephyrexClient, webhookId: string): Promise<ChainWebhookSecret> {
  return ChainWebhookSecretSchema.parse(await client.post(`${path(webhookId)}/secret`, {}));
}

/** Changing and removing a webhook, each guarded by the webhook as loaded. */
export function useChainWebhookActions(): {
  update: GuardedSave<ChainWebhook>;
  remove: GuardedSave<ChainWebhook>;
} {
  const client = useClient();
  const update = useCallback(
    async (seen: ChainWebhook, changes: Partial<ChainWebhook>): Promise<void> => {
      await webhookRecords.update(client, seen, {
        ...(changes.name === undefined ? {} : { name: changes.name }),
        ...(changes.enabled === undefined ? {} : { enabled: changes.enabled }),
      });
    },
    [client],
  );
  const remove = useCallback(
    async (seen: ChainWebhook): Promise<void> => {
      await webhookRecords.remove(client, seen);
    },
    [client],
  );
  return {
    update: useGuardedSave(update, ChainWebhookSchema),
    remove: useGuardedSave(remove, ChainWebhookSchema),
  };
}
