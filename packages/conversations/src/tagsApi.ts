// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// A conversation's tags (qq #811), on the server's labels (meta_labels): a label is made once and
// linked to conversations. A label and its links are seen by whoever made them unless shared, so tags
// are the user's own by default; tagging needs a label the user sees on a conversation they can edit.

import type { SWRResponse } from 'swr';
import { type ZephyrexClient, useList } from 'zephyrex';
import { z } from 'zod';

export const LABEL_ENDPOINT = '/v1/labels';
export const LABEL_LINK_ENDPOINT = '/v1/label-links';
const CONVERSATION_TARGET = 'conversation';

const optionalText = z.string().nullable().optional();

export const LabelSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: optionalText,
  color: optionalText,
  created_at: optionalText,
  updated_at: optionalText,
});
export type Label = z.infer<typeof LabelSchema>;

export const LabelLinkSchema = z.object({
  id: z.string(),
  label_id: z.string(),
  target_type: z.string(),
  target_id: z.string(),
  /** The agent that put the tag there; none: a person did. */
  agent_id: optionalText,
  created_at: optionalText,
  updated_at: optionalText,
});
export type LabelLink = z.infer<typeof LabelLinkSchema>;

const MadeLabelSchema = z.object({ label: LabelSchema });

/** A label's name as the server keeps it: lowercase, words joined by hyphens. */
export const labelName = (typed: string): string =>
  typed
    .trim()
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '')
    .join('-');

/** The labels the user can see, to tag with. */
export function useLabels(): SWRResponse<Label[], Error, undefined> {
  return useList(LABEL_ENDPOINT, 'labels', LabelSchema);
}

/** The tags on a conversation that the user can see. */
export function useConversationTags(conversationId: string): SWRResponse<LabelLink[], Error, undefined> {
  return useList(LABEL_LINK_ENDPOINT, 'label_links', LabelLinkSchema, {
    params: { target_type: CONVERSATION_TARGET, target_id: conversationId },
  });
}

const attachPath = (labelId: string, conversationId: string): string =>
  `${LABEL_ENDPOINT}/${encodeURIComponent(labelId)}/attach/${CONVERSATION_TARGET}/${encodeURIComponent(conversationId)}`;

/**
 * Tags a conversation by name: the user's label of that name, or a new one made for it. Gives the
 * label, so a caller can refresh its list when one was made.
 */
export async function tagConversation(
  client: ZephyrexClient,
  conversationId: string,
  typed: string,
  labels: readonly Label[],
): Promise<Label> {
  const name = labelName(typed);
  const label =
    labels.find((known) => known.name === name) ??
    MadeLabelSchema.parse(await client.post(LABEL_ENDPOINT, { label: { name } })).label;
  await client.post(attachPath(label.id, conversationId), {});
  return label;
}

/** Takes a tag off a conversation, held to the link as it was read. */
export async function untagConversation(client: ZephyrexClient, link: LabelLink): Promise<void> {
  await client.delete(attachPath(link.label_id, link.target_id), link);
}
