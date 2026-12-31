// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, type SyntheticEvent, useCallback, useId, useMemo, useState } from 'react';
import { Button } from '../../../../components/ui/button';
import { Input } from '../../../../components/ui/input';
import { Label } from '../../../../components/ui/label';
import { ListStatus } from '../../../../components/ui/list-status';
import { LoadProblem } from '../../../../components/ui/load-problem';
import { ProblemText } from '../../../../components/ui/problem-text';
import { GuardedConflict } from '../../components/GuardedConflict';
import { type Team, useClient, useServerExtensions, useTeams } from '../../hooks';
import { useGuardedSave, writeProblem } from '../../useGuardedSave';
import { personName, type Person, type Role } from '../team/teamModel';
import { useRoles, useTeammates } from '../team/useTeamManagement';
import {
  ACL_EXTENSION,
  type Denial,
  type DenialField,
  DENIAL_LEVELS,
  DenialSchema,
  type DenialTarget,
  deniedLevels,
  denyAccess,
  isForbidden,
  removeDenial,
  useAccessDenials,
} from './denialsApi';

/** Said where the server keeps no denials, so nobody can be kept out of a record by name. */
export const NO_DENIALS_SERVER = "This server can't keep anyone out of a record by name.";
/** Said to a viewer the server won't show the denials to: they may not share the record. */
export const ONLY_SHARERS = 'Only someone who may share this says who is kept out of it.';
const CHOOSE_WHO = 'Choose who to keep out.';
const CHOOSE_WHAT = 'Choose what they may not do.';
const NOT_MADE = 'They could not be kept out.';
const EVERYONE_IN_TEAM = '';

/** An `<input type=date>` value as the end of that day in the viewer's time zone, or none. */
export const endOfDay = (date: string): string | null => (date === '' ? null : new Date(`${date}T23:59:59`).toISOString());

interface Names {
  people: ReadonlyMap<string, Person>;
  teams: ReadonlyMap<string, Team>;
  roles: ReadonlyMap<string, Role>;
}

const roleName = (role: Role | undefined): string => role?.friendly_name ?? role?.name ?? 'a role';

/** Who `denial` keeps out, in words: a person, a team, or one role's holders within a team. */
export function deniedWho(denial: Denial, { people, teams, roles }: Names): string {
  if (denial.user_id !== null && denial.user_id !== undefined) {
    const person = people.get(denial.user_id);
    return person === undefined ? `User ${denial.user_id}` : personName(person);
  }
  const team = teams.get(denial.team_id ?? '')?.name ?? `Team ${denial.team_id ?? ''}`;
  if (denial.role_id === null || denial.role_id === undefined) {
    return `Everyone in ${team}`;
  }
  return `${roleName(roles.get(denial.role_id))}s in ${team}`;
}

/** What `denial` forbids, in words; a no to seeing it says so, since it forbids the rest too. */
export function deniedWhat(denial: Denial): string {
  if (denial.deny_view) {
    return 'May not see it, nor do anything else with it';
  }
  return `May not ${deniedLevels(denial)
    .map(({ label }) => label.toLowerCase())
    .join(', ')}`;
}

const until = (denial: Denial): string =>
  denial.expires_at === null || denial.expires_at === undefined
    ? 'until it is removed'
    : `until ${new Date(denial.expires_at).toLocaleDateString()}`;

function DenialRow({
  denial,
  who,
  onRemove,
}: {
  denial: Denial;
  who: string;
  onRemove: (denial: Denial) => Promise<string | null>;
}): ReactElement {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const remove = (): void => {
    setPending(true);
    void (async (): Promise<void> => {
      setProblem(await onRemove(denial));
      setPending(false);
    })();
  };
  return (
    <li className='grid gap-2 p-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div>
          <p className='font-medium'>{who}</p>
          <p className='text-sm text-muted-foreground'>
            {deniedWhat(denial)}, {until(denial)}.
          </p>
        </div>
        <Button size='sm' variant='outline' disabled={pending} aria-label={`Let ${who} back in`} onClick={remove}>
          Remove
        </Button>
      </div>
      <ProblemText>{problem}</ProblemText>
    </li>
  );
}

/** The roles that can be denied within `teamId`: the system's and the team's own. */
const rolesOf = (roles: readonly Role[], teamId: string): Role[] =>
  roles.filter((role) => role.team_id === null || role.team_id === undefined || role.team_id === teamId);

/** The form for one new denial: who, what they may not do, and until when. */
function DenyForm({
  people,
  teams,
  roles,
  onDeny,
}: {
  people: readonly Person[];
  teams: readonly Team[];
  roles: readonly Role[];
  onDeny: (target: DenialTarget, fields: DenialField[], expiresAt: string | null) => Promise<string | null>;
}): ReactElement {
  const ids = { person: useId(), team: useId(), role: useId(), expiry: useId(), kind: useId() };
  const [kind, setKind] = useState<'user' | 'team'>('user');
  const [userId, setUserId] = useState('');
  const [teamId, setTeamId] = useState('');
  const [roleId, setRoleId] = useState(EVERYONE_IN_TEAM);
  const [fields, setFields] = useState<ReadonlySet<DenialField>>(new Set());
  const [expiry, setExpiry] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const target = (): DenialTarget | null => {
    if (kind === 'user') {
      return userId === '' ? null : { kind, userId };
    }
    return teamId === '' ? null : { kind, teamId, roleId: roleId === EVERYONE_IN_TEAM ? null : roleId };
  };
  const toggle = (field: DenialField, on: boolean): void => {
    const next = new Set(fields);
    if (on) {
      next.add(field);
    } else {
      next.delete(field);
    }
    setFields(next);
  };
  const submit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const who = target();
    if (who === null) {
      setProblem(CHOOSE_WHO);
      return;
    }
    if (fields.size === 0) {
      setProblem(CHOOSE_WHAT);
      return;
    }
    void (async (): Promise<void> => {
      const refused = await onDeny(who, [...fields], endOfDay(expiry));
      setProblem(refused);
      if (refused === null) {
        setUserId('');
        setTeamId('');
        setRoleId(EVERYONE_IN_TEAM);
        setFields(new Set());
        setExpiry('');
      }
    })();
  };

  return (
    <form className='grid gap-3 rounded-md border p-4' aria-label='Keep someone out' onSubmit={submit}>
      <fieldset className='flex flex-wrap gap-4'>
        <legend className='mb-1 text-sm font-medium'>Who</legend>
        <label className='flex items-center gap-2 text-sm'>
          <input type='radio' name={ids.kind} checked={kind === 'user'} onChange={() => setKind('user')} />A person
        </label>
        <label className='flex items-center gap-2 text-sm'>
          <input type='radio' name={ids.kind} checked={kind === 'team'} onChange={() => setKind('team')} />A team
        </label>
      </fieldset>
      {kind === 'user' ? (
        <div className='grid gap-1'>
          <Label htmlFor={ids.person}>Person</Label>
          <select
            id={ids.person}
            className='rounded-md border bg-background px-2 py-2 text-sm'
            value={userId}
            onChange={(event) => setUserId(event.target.value)}
          >
            <option value=''>Choose someone…</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {personName(person)}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div className='flex flex-wrap gap-2'>
          <div className='grid gap-1'>
            <Label htmlFor={ids.team}>Team</Label>
            <select
              id={ids.team}
              className='rounded-md border bg-background px-2 py-2 text-sm'
              value={teamId}
              onChange={(event) => {
                setTeamId(event.target.value);
                setRoleId(EVERYONE_IN_TEAM);
              }}
            >
              <option value=''>Choose a team…</option>
              {teams.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>
          </div>
          <div className='grid gap-1'>
            <Label htmlFor={ids.role}>Who in it</Label>
            <select
              id={ids.role}
              className='rounded-md border bg-background px-2 py-2 text-sm'
              value={roleId}
              disabled={teamId === ''}
              onChange={(event) => setRoleId(event.target.value)}
            >
              <option value={EVERYONE_IN_TEAM}>Everyone in the team</option>
              {rolesOf(roles, teamId).map((role) => (
                <option key={role.id} value={role.id}>
                  {roleName(role)}s only
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      <fieldset className='grid gap-1'>
        <legend className='mb-1 text-sm font-medium'>May not</legend>
        {DENIAL_LEVELS.map(({ field, label, hint }) => (
          <label key={field} className='flex items-center gap-2 text-sm'>
            <input type='checkbox' checked={fields.has(field)} onChange={(event) => toggle(field, event.target.checked)} />
            {label}
            {hint !== null && <span className='text-muted-foreground'>({hint})</span>}
          </label>
        ))}
      </fieldset>
      <div className='grid gap-1'>
        <Label htmlFor={ids.expiry}>Until (optional)</Label>
        <Input id={ids.expiry} type='date' value={expiry} onChange={(event) => setExpiry(event.target.value)} />
      </div>
      <ProblemText>{problem}</ProblemText>
      <div>
        <Button type='submit'>Keep them out</Button>
      </div>
    </form>
  );
}

/** The record's denials and the form for another, for a viewer the server shows them to. */
function DenialsOf({ resourceType, resourceId }: { resourceType: string; resourceId: string }): ReactElement {
  const client = useClient();
  const { data: denials, error, isLoading, mutate } = useAccessDenials(resourceType, resourceId);
  const { data: people = [] } = useTeammates();
  const { data: teams = [] } = useTeams();
  const { data: roles = [] } = useRoles();
  const [problem, setProblem] = useState<string | null>(null);
  const names = useMemo<Names>(
    () => ({
      people: new Map(people.map((person) => [person.id, person])),
      teams: new Map(teams.map((team) => [team.id, team])),
      roles: new Map(roles.map((role) => [role.id, role])),
    }),
    [people, teams, roles],
  );
  const remove = useGuardedSave(
    useCallback(
      async (seen: Denial): Promise<void> => {
        await removeDenial(client, seen);
        await mutate();
      },
      [client, mutate],
    ),
    DenialSchema,
  );

  if (isForbidden(error)) {
    return <p className='text-sm text-muted-foreground'>{ONLY_SHARERS}</p>;
  }

  const deny = async (target: DenialTarget, fields: DenialField[], expiresAt: string | null): Promise<string | null> => {
    const refused = await writeProblem(
      denyAccess(client, resourceType, resourceId, target, { fields, expiresAt }),
      NOT_MADE,
    );
    if (refused === null) {
      await mutate();
    }
    return refused;
  };
  const settleRemove = async (removing: Promise<boolean>): Promise<string | null> =>
    writeProblem(removing, 'They could not be let back in.');

  return (
    <div className='grid gap-4'>
      <p className='text-sm text-muted-foreground'>
        A no here beats every grant and share they have or are given later. The owner, whoever made it and its team&apos;s
        admins keep their access. A public link stays open to anyone who has it: remove those too.
      </p>
      <GuardedConflict
        action={remove}
        applyLabel='Remove anyway'
        onResolve={(writing) => {
          void settleRemove(writing).then(setProblem);
        }}
      />
      <ProblemText>{problem}</ProblemText>
      {error !== undefined && <LoadProblem what='who is kept out of it' error={error} onRetry={mutate} />}
      {error === undefined && (denials?.length ?? 0) === 0 && (
        <ListStatus loading={isLoading}>Nobody is kept out of it.</ListStatus>
      )}
      {denials !== undefined && denials.length > 0 && (
        <ul aria-label='Kept out' className='divide-y rounded-md border'>
          {denials.map((denial) => (
            <DenialRow
              key={denial.id}
              denial={denial}
              who={deniedWho(denial, names)}
              onRemove={async (seen) => settleRemove(remove.save(seen, {}))}
            />
          ))}
        </ul>
      )}
      <DenyForm people={people} teams={teams} roles={roles} onDeny={deny} />
    </div>
  );
}

/**
 * Who is kept out of one record (`resourceType` is its table, such as `agents`): a no that beats
 * every grant and share. Only someone who may share the record is shown it or may change it; the
 * server tells anyone else so, and nothing more. A server without acl_rbac says so, and nothing is
 * asked of it until its extensions are known.
 */
export function AccessDenials({
  resourceType,
  resourceId,
}: {
  resourceType: string;
  resourceId: string;
}): ReactElement | null {
  const { data: extensions } = useServerExtensions();
  if (extensions === undefined) {
    return null;
  }
  if (!extensions.some(({ name }) => name === ACL_EXTENSION)) {
    return <p className='text-sm text-muted-foreground'>{NO_DENIALS_SERVER}</p>;
  }
  return <DenialsOf resourceType={resourceType} resourceId={resourceId} />;
}
