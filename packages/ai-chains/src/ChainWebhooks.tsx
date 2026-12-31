// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { GuardedConflict, type PageSlotDefinition, shownTime, useClient, writeProblem } from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  type ChainWebhook,
  type ChainWebhookSecret,
  createChainWebhook,
  fireWebhookPath,
  newChainWebhookSecret,
  useChainWebhookActions,
  useChainWebhooks,
  type WebhookTarget,
} from './chainWebhooksApi';

/** The longest name the server keeps for a webhook. */
const MAX_NAME_LENGTH = 200;
const UNNAMED = 'Unnamed webhook';
const CHANGE_FAILED = 'The webhook could not be changed.';

/** What a call to a webhook carries and gets back, for what it starts. */
const CALL_HINTS: Readonly<Record<WebhookTarget['kind'], string>> = {
  chain:
    'A call’s JSON object is the run’s inputs. It runs the chain as you, and answers with the run’s id and how it ended; what the run made is on its page.',
  prompt:
    'A call’s JSON object gives the prompt’s variables their values. It asks your model as you, and answers with the model’s answer; nothing is kept.',
};

/** A webhook's new secret, shown once, with how a caller signs. */
function SecretShownOnce({ secret }: { secret: ChainWebhookSecret }): ReactElement {
  return (
    <div role='status' className='grid gap-1 rounded border p-3 text-xs'>
      <p className='font-medium'>Copy this secret now: it is never shown again.</p>
      <code className='break-all'>{secret.secret}</code>
      <p className='text-muted-foreground'>
        Callers send {secret.timestamp_header} (Unix seconds) and {secret.signature_header}: sha256= the HMAC-SHA256 of the
        timestamp, a dot and the body, keyed by the secret. An unsigned, stale or repeated call is refused.
      </p>
    </div>
  );
}

/** How often a webhook has started something, and when it last did. */
function firedSummary(webhook: Pick<ChainWebhook, 'fire_count' | 'last_fired_at'>): string {
  const count = webhook.fire_count === 1 ? 'Called once' : `Called ${String(webhook.fire_count)} times`;
  return (webhook.last_fired_at ?? '') === '' ? count : `${count}, last ${shownTime(webhook.last_fired_at)}`;
}

/** One webhook: its name, where it is called, switching it on or off, a new secret, and deleting it. */
function WebhookRow({ webhook }: { webhook: ChainWebhook }): ReactElement {
  const client = useClient();
  const id = useId();
  const { update, remove } = useChainWebhookActions();
  const [secret, setSecret] = useState<ChainWebhookSecret | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const settle = (writing: Promise<unknown>, fallback: string): void => {
    void writeProblem(writing, fallback).then(setProblem);
  };
  const title = (webhook.name ?? '') === '' ? UNNAMED : webhook.name;

  return (
    <li className='grid gap-2 px-4 py-3 text-sm'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <span className='font-medium'>{title}</span>
        <div className='flex items-center gap-2'>
          <input
            id={id}
            type='checkbox'
            checked={webhook.enabled}
            onChange={() => settle(update.save(webhook, { enabled: !webhook.enabled }), CHANGE_FAILED)}
          />
          <Label htmlFor={id}>On</Label>
        </div>
      </div>
      <span className='text-xs'>
        POST to <code className='break-all'>{fireWebhookPath(webhook.id)}</code> on the server
      </span>
      <span className='text-xs text-muted-foreground'>
        {webhook.enabled ? firedSummary(webhook) : `Off: its calls start nothing. ${firedSummary(webhook)}`}
      </span>
      <div className='flex flex-wrap gap-2'>
        <Button
          type='button'
          size='sm'
          variant='outline'
          onClick={() =>
            settle(
              (async (): Promise<void> => {
                setSecret(await newChainWebhookSecret(client, webhook.id));
              })(),
              'A new secret could not be made.',
            )
          }
        >
          New signing secret
        </Button>
        <Button
          type='button'
          size='sm'
          variant='ghost'
          onClick={() => settle(remove.save(webhook, {}), 'The webhook could not be deleted.')}
        >
          Delete
        </Button>
      </div>
      {secret !== null && <SecretShownOnce secret={secret} />}
      <GuardedConflict
        action={update}
        fields={[{ key: 'enabled', label: 'On', format: ({ enabled }) => (enabled === true ? 'Yes' : 'No') }]}
        onResolve={(writing) => settle(writing, CHANGE_FAILED)}
      />
      <GuardedConflict
        action={remove}
        applyLabel='Delete anyway'
        onResolve={(writing) => settle(writing, 'The webhook could not be deleted.')}
      />
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/** Make a webhook, then its first secret at once: without one, every call is refused. */
function NewWebhookForm({ target }: { target: WebhookTarget }): ReactElement {
  const client = useClient();
  const id = useId();
  const [label, setLabel] = useState('');
  const [secret, setSecret] = useState<ChainWebhookSecret | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setSecret(null);
    const making = (async (): Promise<void> => {
      const made = await createChainWebhook(client, target, {
        name: label.trim() === '' ? null : label.trim(),
        enabled: true,
      });
      setLabel('');
      setSecret(await newChainWebhookSecret(client, made.id));
    })();
    void writeProblem(making, 'The webhook could not be made.').then(setProblem);
  };

  return (
    <form aria-label='New webhook' className='grid gap-3' noValidate onSubmit={submit}>
      <div className='grid gap-1'>
        <Label htmlFor={id}>What calls it (optional)</Label>
        <Input
          id={id}
          value={label}
          maxLength={MAX_NAME_LENGTH}
          onChange={(event) => {
            setLabel(event.target.value);
            setProblem(null);
          }}
        />
      </div>
      <div>
        <Button type='submit'>Make webhook</Button>
      </div>
      {secret !== null && <SecretShownOnce secret={secret} />}
      <ProblemText>{problem}</ProblemText>
    </form>
  );
}

/** The user's webhooks that start a chain or a prompt from outside, and making another. */
export function ChainWebhooks({ target }: { target: WebhookTarget }): ReactElement {
  const { data: webhooks = [], error, isLoading, mutate } = useChainWebhooks(target);
  return (
    <div className='grid gap-4'>
      <p className='text-xs text-muted-foreground'>{CALL_HINTS[target.kind]}</p>
      {error !== undefined && <LoadProblem what='the webhooks' error={error} onRetry={mutate} />}
      {error === undefined && webhooks.length === 0 && (
        <ListStatus loading={isLoading}>No webhooks: nothing outside starts it.</ListStatus>
      )}
      {webhooks.length > 0 && (
        <ul aria-label='Webhooks' className='divide-y rounded-md border'>
          {webhooks.map((webhook) => (
            <WebhookRow key={webhook.id} webhook={webhook} />
          ))}
        </ul>
      )}
      <NewWebhookForm target={target} />
    </div>
  );
}

/** The webhooks card on a prompt's page, which hands the slot `{ promptId }`. */
export const PromptWebhooksSlot: PageSlotDefinition['component'] = ({ pageProps }) => {
  const promptId = pageProps?.['promptId'];
  if (typeof promptId !== 'string') {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Webhooks</CardTitle>
        <CardDescription>Another program asks this prompt by a signed call, as you.</CardDescription>
      </CardHeader>
      <CardContent>
        <ChainWebhooks target={{ kind: 'prompt', id: promptId }} />
      </CardContent>
    </Card>
  );
};
