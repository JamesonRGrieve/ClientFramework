// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Alert, AlertDescription, AlertTitle } from 'zephyrex/ui/alert';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ListStatus } from 'zephyrex/ui/list-status';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, useId, useState } from 'react';
import { GuardedConflict, useClient, writeProblem } from 'zephyrex';
import {
  type Ability,
  type AgentAbility,
  grantAbility,
  useAbilities,
  useAgentAbilities,
  useAgentAbilityActions,
} from './agentsApi';

/** An ability's name as people read it. */
export const abilityName = ({ friendly_name: friendly, name }: Pick<Ability, 'friendly_name' | 'name'>): string =>
  (friendly ?? '') === '' ? name : (friendly ?? name);

/** The abilities matching `filter` (by name or description), all of them for a blank one. */
export function abilitiesMatching(abilities: readonly Ability[], filter: string): Ability[] {
  const wanted = filter.trim().toLowerCase();
  return wanted === ''
    ? [...abilities]
    : abilities.filter((ability) =>
        [ability.name, ability.friendly_name ?? '', ability.description ?? ''].some((text) =>
          text.toLowerCase().includes(wanted),
        ),
      );
}

/** One ability, and whether the agent may use it: granting it, or enabling or disabling its grant. */
function AbilityRow({
  agentId,
  ability,
  grant,
  ready,
}: {
  agentId: string;
  ability: Ability;
  grant: AgentAbility | undefined;
  /** Whether the grants have loaded: until then the agent's grant is unknown and is not changed. */
  ready: boolean;
}): ReactElement {
  const id = useId();
  const client = useClient();
  const { update } = useAgentAbilityActions(agentId);
  const [problem, setProblem] = useState<string | null>(null);
  const allowed = grant?.enabled === true;

  const toggle = (): void => {
    setProblem(null);
    const changing =
      grant === undefined
        ? (async (): Promise<void> => {
            await grantAbility(client, agentId, ability.id);
          })()
        : update.save(grant, { enabled: !grant.enabled });
    void writeProblem(changing, 'The ability could not be changed.').then(setProblem);
  };

  return (
    <li className='grid gap-1 px-4 py-2 text-sm'>
      <div className='flex items-start gap-2'>
        <input id={id} type='checkbox' className='mt-1' checked={allowed} disabled={!ready} onChange={toggle} />
        <Label htmlFor={id} className='grid gap-0.5'>
          <span>{abilityName(ability)}</span>
          {(ability.description ?? '') !== '' && (
            <span className='font-normal text-muted-foreground'>{ability.description}</span>
          )}
        </Label>
      </div>
      <GuardedConflict
        action={update}
        fields={[{ key: 'enabled', label: 'May use', format: ({ enabled }) => (enabled === true ? 'Yes' : 'No') }]}
        onResolve={(writing) => {
          void writeProblem(writing, 'The ability could not be changed.').then(setProblem);
        }}
      />
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/** What the agent may use: an agent may use only the abilities granted to it and enabled. */
/**
 * What the agent may use, and granting or taking it away. An agent the server marks `imported`
 * (loaded from a file, or cloned from one) carries a warning: someone else wrote its instructions.
 */
export function AgentAbilities({ agentId, imported }: { agentId: string; imported?: boolean | undefined }): ReactElement {
  const filterId = useId();
  const { data: abilities = [], error, isLoading, mutate } = useAbilities();
  const { data: loadedGrants, error: grantsError, mutate: retryGrants } = useAgentAbilities(agentId);
  const grants = loadedGrants ?? [];
  const [filter, setFilter] = useState('');
  const shown = abilitiesMatching(abilities, filter);
  const allowedCount = grants.filter(({ enabled }) => enabled).length;

  return (
    <div className='grid gap-3'>
      {grantsError === undefined ? (
        <p className='text-sm text-muted-foreground'>
          {allowedCount === 1 ? 'It may use 1 ability.' : `It may use ${String(allowedCount)} abilities.`}
        </p>
      ) : (
        <LoadProblem what='what it may use' error={grantsError} onRetry={retryGrants} />
      )}
      {imported === true && (
        <Alert>
          <AlertTitle>It came from a file</AlertTitle>
          <AlertDescription>
            This agent, or the one it was cloned from, was loaded from a file. Whoever made the file wrote its prompts, not
            you. Read its context prompts before you grant it any tools.
          </AlertDescription>
        </Alert>
      )}
      <p className='text-sm text-muted-foreground'>
        With tools, an agent acts with your permissions. If somebody else wrote its context prompts, read them before you
        grant it any.
      </p>
      <div className='grid gap-1'>
        <Label htmlFor={filterId}>Find an ability</Label>
        <Input id={filterId} value={filter} onChange={(event) => setFilter(event.target.value)} />
      </div>
      {error !== undefined && <LoadProblem what='the abilities' error={error} onRetry={mutate} />}
      {error === undefined && shown.length === 0 && <ListStatus loading={isLoading}>No ability matches.</ListStatus>}
      {shown.length > 0 && (
        <ul aria-label='Abilities' className='max-h-96 divide-y overflow-auto rounded-md border'>
          {shown.map((ability) => (
            <AbilityRow
              key={ability.id}
              agentId={agentId}
              ability={ability}
              grant={grants.find(({ ability_id: id }) => id === ability.id)}
              ready={loadedGrants !== undefined}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
