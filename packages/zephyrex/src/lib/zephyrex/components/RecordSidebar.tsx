// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';
// A record page's context sidebar (AGInterface#185): whose records to choose from, the record shown
// (choosing another opens its page), and what can be done with it, each a link. An agent's and a
// chain's page use it, so the two read and behave alike.

import Link from 'next/link.js';
import { useRouter } from 'next/navigation.js';
import { type ReactElement, useId, useState } from 'react';
import { LuList, LuPencil, LuPlus } from 'react-icons/lu';
import { LoadProblem } from '../../../components/ui/load-problem';
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '../../../components/ui/sidebar';
import { useTeams } from '../hooks';

/** A record the sidebar can switch to: its name, and the team that owns it (none: the user's own). */
export interface SwitchableRecord {
  id: string;
  name: string;
  team_id?: string | null | undefined;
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
}

/** The value the owner picker gives the user's own records, which no team holds. */
const PERSONAL = '';

const ACTION_ICONS = { create: LuPlus, edit: LuPencil, list: LuList } as const;

/** The team owning a record, or PERSONAL. */
const ownerOf = (record: SwitchableRecord | undefined): string => record?.team_id ?? PERSONAL;

/**
 * Whose records, which record, and what to do with it. Owners are offered only when some record is a
 * team's: the user's own, then each team holding one.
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
}: RecordSidebarProps): ReactElement {
  const router = useRouter();
  const ids = { owner: useId(), record: useId() };
  const { data: teams = [] } = useTeams();
  const current = records?.find(({ id }) => id === currentId);
  // Until the user picks another owner, the one holding the record shown.
  const [picked, setPicked] = useState<string | null>(null);
  const owner = picked ?? ownerOf(current);
  const owners = [...new Set((records ?? []).map(ownerOf).filter((team) => team !== PERSONAL))];
  const choices = (records ?? []).filter((record) => ownerOf(record) === owner);
  const teamName = (teamId: string): string => teams.find(({ id }) => id === teamId)?.name ?? 'A team you can no longer see';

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
                  value={owner}
                  onChange={(event) => setPicked(event.target.value)}
                >
                  <option value={PERSONAL}>Your own {plural}</option>
                  {owners.map((team) => (
                    <option key={team} value={team}>
                      {teamName(team)}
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
      </SidebarGroup>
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
      </SidebarGroup>
    </>
  );
}
