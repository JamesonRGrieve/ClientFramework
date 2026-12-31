// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, useId, useState } from 'react';
import {
  GuardedConflict,
  type ServerExtension,
  type Team,
  useClient,
  useServerExtensions,
  useTeams,
  useUser,
  writeProblem,
} from 'zephyrex';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  chooseExtension,
  choiceOf,
  extensionTitle,
  ruleOf,
  type TeamExtension,
  type UserExtension,
  useChoiceChange,
  useExtensionChoices,
  useTeamExtensionRules,
} from './extensionRulesApi';

const formatChoice = ({ enabled }: Partial<UserExtension>): string => (enabled === false ? 'Off' : 'On');

/** Writes `write` to each of `rows` in turn, stopping at the first that is not saved. */
const inTurn = async (rows: readonly UserExtension[], write: (row: UserExtension) => Promise<boolean>): Promise<boolean> =>
  rows.reduce<Promise<boolean>>(async (before, row) => (await before) && write(row), Promise.resolve(true));

/** What each of the user's teams that rules on an extension says about it, one sentence a team. */
export function teamsRuling(rules: readonly TeamExtension[], teams: readonly Team[]): string[] {
  const teamIds = [...new Set(rules.map(({ team_id: teamId }) => teamId))];
  return teamIds.flatMap((teamId) => {
    const rule = ruleOf(rules.filter(({ team_id: ruleTeam }) => ruleTeam === teamId));
    if (rule === 'user') {
      return [];
    }
    const name = teams.find(({ id }) => id === teamId)?.name ?? 'A team of yours';
    return [`${name} has it ${rule} for its agents, whatever you choose.`];
  });
}

/** One extension, the user's own choice about it, and what their teams say. */
function ChoiceRow({
  userId,
  extension,
  choicesAboutIt,
  ruling,
}: {
  userId: string;
  extension: ServerExtension;
  choicesAboutIt: readonly UserExtension[];
  ruling: readonly string[];
}): ReactElement {
  const client = useClient();
  const id = useId();
  const { mutate } = useExtensionChoices();
  const change = useChoiceChange();
  const [problem, setProblem] = useState<string | null>(null);
  const settle = (writing: Promise<unknown>): void => {
    void writeProblem(writing, 'Your choice could not be saved.').then(setProblem);
  };
  const enabled = choiceOf(choicesAboutIt);

  const choose = (next: boolean): void => {
    if (choicesAboutIt.length === 0) {
      settle(
        (async (): Promise<void> => {
          await chooseExtension(client, userId, extension.id, next);
          await mutate();
        })(),
      );
      return;
    }
    // Every choice about it turns, or one left off would still count.
    settle(inTurn(choicesAboutIt, async (row) => change.save(row, { enabled: next })));
  };

  return (
    <li className='grid gap-1 px-4 py-3 text-sm'>
      <div className='flex items-center gap-2'>
        <input
          id={id}
          type='checkbox'
          checked={enabled}
          onChange={(event) => {
            choose(event.target.checked);
          }}
        />
        <label htmlFor={id} className='font-medium'>
          {extensionTitle(extension.name)}
        </label>
      </div>
      {(extension.description ?? '') !== '' && (
        <span className='text-xs text-muted-foreground'>{extension.description}</span>
      )}
      {ruling.map((sentence) => (
        <span key={sentence} className='text-xs'>
          {sentence}
        </span>
      ))}
      <GuardedConflict
        action={change}
        fields={[{ key: 'enabled', label: 'Your choice', format: formatChoice }]}
        onResolve={settle}
      />
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/**
 * The user's own choice of which extensions their agents and chains may use, on their account page:
 * each extension the server runs, on unless they switch it off. It counts for their agents with no
 * team, and in a team that leaves it to each person; where one of their teams rules an extension
 * off or on, that says so.
 */
export function ExtensionChoices(): ReactElement {
  const { data: user } = useUser();
  const extensions = useServerExtensions();
  const choices = useExtensionChoices();
  const rules = useTeamExtensionRules();
  const teams = useTeams();
  const error = extensions.error ?? choices.error ?? rules.error ?? teams.error;
  let body: ReactElement;
  if (error !== undefined) {
    body = (
      <LoadProblem
        what='your extensions'
        error={error}
        onRetry={async () => {
          await Promise.all([extensions.mutate(), choices.mutate(), rules.mutate(), teams.mutate()]);
        }}
      />
    );
  } else if (
    user === undefined ||
    extensions.data === undefined ||
    choices.data === undefined ||
    rules.data === undefined ||
    teams.data === undefined
  ) {
    body = <ListStatus loading>No extensions.</ListStatus>;
  } else if (extensions.data.length === 0) {
    body = <ListStatus loading={false}>This server runs no extensions.</ListStatus>;
  } else {
    const mine = choices.data;
    const ruled = rules.data;
    const myTeams = teams.data;
    const userId = user.id;
    body = (
      <ul aria-label='Extensions your agents may use' className='divide-y rounded-md border'>
        {extensions.data.map((extension) => (
          <ChoiceRow
            key={extension.id}
            userId={userId}
            extension={extension}
            choicesAboutIt={mine.filter(({ extension_id: extensionId }) => extensionId === extension.id)}
            ruling={teamsRuling(
              ruled.filter(({ extension_id: extensionId }) => extensionId === extension.id),
              myTeams,
            )}
          />
        ))}
      </ul>
    );
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Extensions your agents use</CardTitle>
        <CardDescription>
          What agents and chains acting for you may use: always for those with no team, and in a team that leaves it to each
          person. Switching one off takes its tools away from the next turn on; it grants nothing.
        </CardDescription>
      </CardHeader>
      <CardContent>{body}</CardContent>
    </Card>
  );
}
