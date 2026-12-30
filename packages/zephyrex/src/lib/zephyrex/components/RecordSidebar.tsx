// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// A record page's context sidebar (AGInterface#185): whose records to choose from, the record shown
// (choosing another opens its page), and what can be done with it, each a link. An agent's and a
// chain's page use it, so the two read and behave alike.

import Link from 'next/link.js';
import { useRouter } from 'next/navigation.js';
import { type ReactElement, type ReactNode, useId, useState } from 'react';
import { LuList, LuPencil, LuPlus } from 'react-icons/lu';
import { LoadProblem } from '../../../components/ui/load-problem';
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '../../../components/ui/sidebar';
import { useTeams, useUser } from '../hooks';

/** A record the sidebar can switch to: its name, the team that holds it, and the user who made it. */
export interface SwitchableRecord {
  id: string;
  name: string;
  team_id?: string | null | undefined;
  user_id?: string | null | undefined;
}

/** Something to do with the record, as a link: `create` makes another, `edit` changes this one, `list` shows them all. */
export interface RecordSidebarAction {
  label: string;
  href: string;
  kind: 'create' | 'edit' | 'list';
}

export interface RecordSidebarProps {
  /** What one record is called, capitalised: 'Agent'. */
  noun: string;
  /** What several are called, in lower case: 'agents'. */
  plural: string;
  /** The records the user can see; undefined while they load. */
  records: readonly SwitchableRecord[] | undefined;
  error: Error | undefined;
  onRetry: () => Promise<unknown>;
  /** The record whose page this is. */
  currentId: string;
  /** Its page, for a record. */
  hrefOf: (id: string) => string;
  actions: readonly RecordSidebarAction[];
  /** Settings of the record shown, between choosing it and its functions (an agent's rotation). */
  settings?: ReactNode;
  /** Functions of the record shown that are buttons, not links, after the links (an agent's clone). */
  functions?: ReactNode;
}

/** The value the owner picker gives the user's own records, which no team holds. */
const PERSONAL = '';
/** Its value for records no team holds that another user made, and the user may see. */
const SHARED = '~shared';

const ACTION_ICONS = { create: LuPlus, edit: LuPencil, list: LuList } as const;

/**
 * Whose a record is: the team holding it; else the user's own (PERSONAL) or another's (SHARED), by
 * who made it. A record that doesn't name its maker is taken as the user's own.
 */
const ownerOf = (record: SwitchableRecord | undefined, me: string): string => {
  if ((record?.team_id ?? null) !== null) {
    return record?.team_id ?? PERSONAL;
  }
  const maker = record?.user_id ?? null;
  return maker === null || maker === me ? PERSONAL : SHARED;
};

/**
 * Whose records, which record, and what to do with it. Owners are offered once the user is known,
 * and only when some record isn't the user's own: theirs, those shared with them, then each team
 * holding one. A team is named once the teams have loaded; until then it is only "A team".
 */
export function RecordSidebar({
  noun,
  plural,
  records,
  error,
  onRetry,
  currentId,
  hrefOf,
  actions,
  settings,
  functions,
}: RecordSidebarProps): ReactElement {
  const router = useRouter();
  const ids = { owner: useId(), record: useId() };
  const { data: user } = useUser();
  const { data: teams, error: teamsError, mutate: retryTeams } = useTeams();
  const current = records?.find(({ id }) => id === currentId);
  // Until the user picks another owner, the one holding the record shown.
  const [picked, setPicked] = useState<string | null>(null);
  // Until the user is known, whose a record is can't be told: every record is offered, and no owner.
  const me = user?.id;
  const owner = me === undefined ? null : (picked ?? ownerOf(current, me));
  const owners =
    me === undefined
      ? []
      : [...new Set((records ?? []).map((record) => ownerOf(record, me)).filter((key) => key !== PERSONAL))];
  const choices =
    me === undefined || owner === null ? (records ?? []) : (records ?? []).filter((record) => ownerOf(record, me) === owner);
  const ownerName = (key: string): string => {
    if (key === SHARED) {
      return 'Shared with you';
    }
    if (teams === undefined) {
      return 'A team';
    }
    return teams.find(({ id }) => id === key)?.name ?? 'A team you can no longer see';
  };
  const teamsShown = owners.some((key) => key !== SHARED);

  return (
    <>
      <SidebarGroup>
        {error === undefined ? (
          <SidebarGroupLabel asChild>
            <label htmlFor={ids.record}>{noun}</label>
          </SidebarGroupLabel>
        ) : (
          <SidebarGroupLabel>{noun}</SidebarGroupLabel>
        )}
        {error === undefined ? (
          <div className='grid w-full gap-2 px-2 group-data-[collapsible=icon]:hidden'>
            {owners.length > 0 && (
              <>
                <label htmlFor={ids.owner} className='sr-only'>
                  Whose {plural}
                </label>
                <select
                  id={ids.owner}
                  className='w-full rounded-md border bg-background px-3 py-2 text-sm'
                  value={owner ?? PERSONAL}
                  onChange={(event) => setPicked(event.target.value)}
                >
                  <option value={PERSONAL}>Your own {plural}</option>
                  {owners.map((key) => (
                    <option key={key} value={key}>
                      {ownerName(key)}
                    </option>
                  ))}
                </select>
              </>
            )}
            <select
              id={ids.record}
              className='w-full rounded-md border bg-background px-3 py-2 text-sm'
              value={choices.some(({ id }) => id === currentId) ? currentId : PERSONAL}
              disabled={records === undefined}
              onChange={(event) => {
                if (event.target.value !== PERSONAL) {
                  router.push(hrefOf(event.target.value));
                }
              }}
            >
              {records === undefined && <option value={PERSONAL}>Loading {plural}…</option>}
              {records !== undefined && !choices.some(({ id }) => id === currentId) && (
                <option value={PERSONAL}>Choose one…</option>
              )}
              {choices.map((record) => (
                <option key={record.id} value={record.id}>
                  {record.name}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <LoadProblem what={`your ${plural}`} error={error} onRetry={onRetry} className='mx-2 w-auto' />
        )}
        {teamsShown && teamsError !== undefined && (
          <LoadProblem what='your teams' error={teamsError} onRetry={retryTeams} className='mx-2 mt-2 w-auto' />
        )}
      </SidebarGroup>
      {settings !== undefined && (
        <SidebarGroup>
          <SidebarGroupLabel>{noun} settings</SidebarGroupLabel>
          <div className='w-full px-2 group-data-[collapsible=icon]:hidden'>{settings}</div>
        </SidebarGroup>
      )}
      <SidebarGroup>
        <SidebarGroupLabel>{noun} functions</SidebarGroupLabel>
        <SidebarMenu>
          {actions.map(({ label, href, kind }) => {
            const Icon = ACTION_ICONS[kind];
            return (
              <SidebarMenuItem key={label}>
                <SidebarMenuButton asChild tooltip={label}>
                  <Link href={href}>
                    <Icon className='h-4 w-4' aria-hidden />
                    <span>{label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
        {functions !== undefined && <div className='w-full px-2 pt-2 group-data-[collapsible=icon]:hidden'>{functions}</div>}
      </SidebarGroup>
    </>
  );
}
