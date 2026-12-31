// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, useId, useState } from 'react';
import { GuardedConflict, type ProviderInstance, useClient, useProviderInstances, writeProblem } from 'zephyrex';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  type AgentModel,
  linkAgentModel,
  type ModelUse,
  modelUse,
  useAgentModelActions,
  useAgentModels,
} from './agentModelsApi';
import { useRotationName } from './RotationPicker';

const CHANGE_FAILED = 'How it uses this model could not be changed.';

/** What each way of using a model reads as in its picker. */
const USE_LABELS: Readonly<Record<ModelUse, string>> = {
  rotation: 'As its rotation says',
  pinned: 'Pinned',
  off: 'Off for this agent',
};
const USES: readonly ModelUse[] = ['rotation', 'pinned', 'off'];

const isUse = (value: string): value is ModelUse => USES.some((use) => use === value);

const formatUse = ({ enabled }: Partial<AgentModel>): string => USE_LABELS[enabled === true ? 'pinned' : 'off'];

/** A model's name, with the model it serves when it names one. */
const instanceTitle = (instance: ProviderInstance): string =>
  (instance.model_name ?? '') === '' ? instance.name : `${instance.name} (${instance.model_name ?? ''})`;

/** Writes `write` to each of `rows` in turn, stopping at the first that is not saved. */
const inTurn = async (rows: readonly AgentModel[], write: (row: AgentModel) => Promise<boolean>): Promise<boolean> =>
  rows.reduce<Promise<boolean>>(async (before, row) => (await before) && write(row), Promise.resolve(true));

/**
 * One model the user can see and how the agent uses it. Choosing "as its rotation says" removes the
 * agent's links to it; pinned and off are the same link, turned.
 */
function ModelRow({
  agentId,
  instance,
  linksToIt,
}: {
  agentId: string;
  instance: ProviderInstance;
  linksToIt: readonly AgentModel[];
}): ReactElement {
  const client = useClient();
  const id = useId();
  const { mutate } = useAgentModels(agentId);
  const { update, remove } = useAgentModelActions(agentId);
  const [problem, setProblem] = useState<string | null>(null);
  const settle = (writing: Promise<unknown>): void => {
    void writeProblem(writing, CHANGE_FAILED).then(setProblem);
  };
  const current = modelUse(linksToIt);

  const choose = (use: ModelUse): void => {
    if (use === current) {
      return;
    }
    if (current === 'rotation') {
      settle(
        (async (): Promise<void> => {
          await linkAgentModel(client, agentId, instance.id, use === 'pinned');
          await mutate();
        })(),
      );
    } else if (use === 'rotation') {
      settle(inTurn(linksToIt, async (link) => remove.save(link, {})));
    } else if (use === 'pinned') {
      // Every link that is off is turned, or the one left off would still win.
      const off = linksToIt.filter(({ enabled }) => !enabled);
      settle(inTurn(off, async (link) => update.save(link, { enabled: true })));
    } else {
      settle(inTurn(linksToIt.slice(0, 1), async (link) => update.save(link, { enabled: false })));
    }
  };

  return (
    <li className='grid gap-2 px-4 py-3 text-sm'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <Label htmlFor={id}>{instanceTitle(instance)}</Label>
        <select
          id={id}
          className='rounded-md border bg-background px-2 py-1 text-sm'
          value={current}
          onChange={(event) => {
            if (isUse(event.target.value)) {
              choose(event.target.value);
            }
          }}
        >
          {USES.map((use) => (
            <option key={use} value={use}>
              {USE_LABELS[use]}
            </option>
          ))}
        </select>
      </div>
      {instance.enabled === false && (
        <span className='text-xs text-muted-foreground'>Switched off for everyone: no agent thinks on it.</span>
      )}
      <GuardedConflict
        action={update}
        fields={[{ key: 'enabled', label: 'How it uses this model', format: formatUse }]}
        onResolve={settle}
      />
      <GuardedConflict action={remove} applyLabel='Put it back anyway' onResolve={settle} />
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/** A link to a model the user can no longer see: it can only be removed. */
function UnseenModelRow({ agentId, link }: { agentId: string; link: AgentModel }): ReactElement {
  const { remove } = useAgentModelActions(agentId);
  const [problem, setProblem] = useState<string | null>(null);
  const settle = (writing: Promise<unknown>): void => {
    void writeProblem(writing, 'The link could not be removed.').then(setProblem);
  };
  return (
    <li className='grid gap-2 px-4 py-3 text-sm'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <span>A model you can no longer see: {link.enabled ? 'pinned' : 'off for this agent'}</span>
        <Button type='button' size='sm' variant='ghost' onClick={() => settle(remove.save(link, {}))}>
          Remove
        </Button>
      </div>
      <GuardedConflict action={remove} applyLabel='Remove anyway' onResolve={settle} />
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/**
 * What the agent thinks on, in one sentence, as the server picks it: its pins (a model linked both
 * ways is off), in the order linked; with none, its rotation; with neither, nothing, and its turns
 * fail. A pinned agent none of whose pins can be used fails too, never falling back to its rotation.
 */
function thinksOn(
  links: readonly AgentModel[],
  seen: readonly ProviderInstance[],
  /** The rotation’s name, or null for none. */
  rotation: string | null,
): string {
  const off = new Set(links.filter(({ enabled }) => !enabled).map(({ provider_instance_id: instance }) => instance));
  const pinned = [
    ...new Set(
      links
        .filter(({ enabled, provider_instance_id: instance }) => enabled && !off.has(instance))
        .map(({ provider_instance_id: instance }) => instance),
    ),
  ];
  const offModels = off.size === 1 ? 'One model is' : `${String(off.size)} models are`;
  const never = off.size === 0 ? '' : ` ${offModels} off for it.`;
  if (pinned.length > 0) {
    const pins = pinned.map((instanceId) => seen.find(({ id }) => id === instanceId));
    if (pins.every((pin) => pin?.enabled === false)) {
      return `Every model it is pinned to is switched off for everyone, so its turns fail until one is switched on or another is pinned.${never}`;
    }
    const names = pins.map((pin) => (pin === undefined ? 'a model you can no longer see' : instanceTitle(pin)));
    return `It thinks only on its pinned models, in the order pinned: ${names.join(', ')}.${never}`;
  }
  if (rotation === null) {
    return `It has no models to think on, so its turns fail: choose a rotation it thinks with, or pin a model.${never}`;
  }
  return `It thinks on its rotation, ${rotation}.${never}`;
}

/**
 * Which models an agent thinks on: each model the user can see, as its rotation says, pinned (an
 * agent with any pins thinks only on them) or switched off for this agent alone. What the abilities
 * it calls use is not set here: those run as its owner.
 */
export function AgentModels({
  agentId,
  rotationId,
}: {
  agentId: string;
  rotationId: string | null | undefined;
}): ReactElement {
  const instances = useProviderInstances();
  const links = useAgentModels(agentId);
  const rotationName = useRotationName();
  const error = instances.error ?? links.error;
  if (error !== undefined) {
    return (
      <LoadProblem
        what='the models'
        error={error}
        onRetry={async () => {
          await Promise.all([instances.mutate(), links.mutate()]);
        }}
      />
    );
  }
  if (instances.data === undefined || links.data === undefined) {
    return <ListStatus loading>No models.</ListStatus>;
  }
  const seen = instances.data;
  const linked = links.data;
  const linksTo = (instanceId: string): AgentModel[] =>
    linked.filter(({ provider_instance_id: instance }) => instance === instanceId);
  const unseen = linked.filter(({ provider_instance_id: instance }) => !seen.some(({ id }) => id === instance));
  return (
    <div className='grid gap-4'>
      <p className='text-sm'>
        {thinksOn(linked, seen, rotationId === null || rotationId === undefined ? null : rotationName(rotationId))}
      </p>
      {seen.length === 0 && unseen.length === 0 ? (
        <ListStatus loading={false}>No models you can see to pin or switch off.</ListStatus>
      ) : (
        <ul aria-label='Models' className='divide-y rounded-md border'>
          {seen.map((instance) => (
            <ModelRow key={instance.id} agentId={agentId} instance={instance} linksToIt={linksTo(instance.id)} />
          ))}
          {unseen.map((link) => (
            <UnseenModelRow key={link.id} agentId={agentId} link={link} />
          ))}
        </ul>
      )}
      <p className='text-xs text-muted-foreground'>
        Pinned or off is for this agent alone. The abilities it calls run as its owner, on the owner’s models.
      </p>
    </div>
  );
}
