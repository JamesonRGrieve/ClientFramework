// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, useId, useState } from 'react';
import {
  GuardedConflict,
  type ServerExtension,
  type TeamSectionProps,
  useClient,
  useServerExtensions,
  writeProblem,
} from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  EXTENSION_RULES,
  type ExtensionRule,
  extensionTitle,
  isExtensionRule,
  ruleExtension,
  ruleOf,
  type TeamExtension,
  useTeamExtensionRules,
  useTeamRuleChange,
} from './extensionRulesApi';

/** What each rule reads as in its picker, and as a member reads it. */
export const RULE_LABELS: Readonly<Record<ExtensionRule, string>> = {
  off: 'Off for the team',
  on: 'On for the team',
  user: 'Up to each person',
};

const formatRule = ({ rule }: Partial<TeamExtension>): string => RULE_LABELS[rule ?? 'user'];

/** Writes `write` to each of `rows` in turn, stopping at the first that is not saved. */
const inTurn = async (rows: readonly TeamExtension[], write: (row: TeamExtension) => Promise<boolean>): Promise<boolean> =>
  rows.reduce<Promise<boolean>>(async (before, row) => (await before) && write(row), Promise.resolve(true));

/** One extension and the team's rule about it: a picker for an admin, the rule in words for anyone else. */
function RuleRow({
  teamId,
  extension,
  rulesAboutIt,
  admin,
}: {
  teamId: string;
  extension: ServerExtension;
  rulesAboutIt: readonly TeamExtension[];
  admin: boolean;
}): ReactElement {
  const client = useClient();
  const id = useId();
  const { mutate } = useTeamExtensionRules(teamId);
  const change = useTeamRuleChange(teamId);
  const [problem, setProblem] = useState<string | null>(null);
  const settle = (writing: Promise<unknown>): void => {
    void writeProblem(writing, 'The team’s rule could not be changed.').then(setProblem);
  };
  const current = ruleOf(rulesAboutIt);
  const title = extensionTitle(extension.name);

  const choose = (rule: ExtensionRule): void => {
    if (rule === current) {
      return;
    }
    if (rulesAboutIt.length === 0) {
      settle(
        (async (): Promise<void> => {
          await ruleExtension(client, teamId, extension.id, rule);
          await mutate();
        })(),
      );
      return;
    }
    // Every rule about it turns, or a stricter one left behind would still count.
    settle(inTurn(rulesAboutIt, async (row) => change.save(row, { rule })));
  };

  return (
    <li className='grid gap-1 px-4 py-3 text-sm'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        {admin ? <Label htmlFor={id}>{title}</Label> : <span className='font-medium'>{title}</span>}
        {admin ? (
          <select
            id={id}
            className='rounded-md border bg-background px-2 py-1 text-sm'
            value={current}
            onChange={(event) => {
              if (isExtensionRule(event.target.value)) {
                choose(event.target.value);
              }
            }}
          >
            {EXTENSION_RULES.map((rule) => (
              <option key={rule} value={rule}>
                {RULE_LABELS[rule]}
              </option>
            ))}
          </select>
        ) : (
          <span>{RULE_LABELS[current]}</span>
        )}
      </div>
      {(extension.description ?? '') !== '' && (
        <span className='text-xs text-muted-foreground'>{extension.description}</span>
      )}
      <GuardedConflict
        action={change}
        fields={[{ key: 'rule', label: 'The team’s rule', format: formatRule }]}
        onResolve={settle}
      />
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/**
 * Which extensions the team's agents and chains may use, below the team's members: each extension
 * the server runs, off or on for the whole team, or up to each person (the default). Its admins
 * choose; its members read. A rule only takes tools away, from the next turn or step on.
 */
export function TeamExtensionRules({ teamId, admin }: TeamSectionProps): ReactElement {
  const extensions = useServerExtensions();
  const rules = useTeamExtensionRules(teamId);
  const error = extensions.error ?? rules.error;
  let body: ReactElement;
  if (error !== undefined) {
    body = (
      <LoadProblem
        what='the team’s extensions'
        error={error}
        onRetry={async () => {
          await Promise.all([extensions.mutate(), rules.mutate()]);
        }}
      />
    );
  } else if (extensions.data === undefined || rules.data === undefined) {
    body = <ListStatus loading>No extensions.</ListStatus>;
  } else if (extensions.data.length === 0) {
    body = <ListStatus loading={false}>This server runs no extensions.</ListStatus>;
  } else {
    const ruled = rules.data;
    body = (
      <ul aria-label='Extensions the team’s agents may use' className='divide-y rounded-md border'>
        {extensions.data.map((extension) => (
          <RuleRow
            key={extension.id}
            teamId={teamId}
            extension={extension}
            rulesAboutIt={ruled.filter(({ extension_id: extensionId }) => extensionId === extension.id)}
            admin={admin}
          />
        ))}
      </ul>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Extensions for the team’s agents</CardTitle>
        <CardDescription>
          {admin
            ? 'What the team’s agents and chains may use. Up to each person follows the choice of whoever they act for. A rule takes tools away and grants none, from the next turn on.'
            : 'What the team’s agents and chains may use, as the team’s admins set it. Where it is up to each person, your own choice on your account page counts.'}
        </CardDescription>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}
