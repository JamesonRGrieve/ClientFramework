// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ListStatus } from 'zephyrex/ui/list-status';
import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useState } from 'react';
import { ACTIVITY_PARAM, activityElementId, useLinkedId, useLinkedTarget } from 'zephyrex';
import { type ActivityNode, type Turn, useActivity, useActivityTree, useTurns } from './triggersApi';
import { activityState, turnSummary } from './turnDisplay';

/** How many of the newest turns are listed. */
const SHOWN_TURNS = 20;

/**
 * One activity and, nested under it, what it did along the way. The one the address links to
 * (`linkedId`) is scrolled to and marked.
 */
function ActivityItem({ node, linkedId }: { node: ActivityNode; linkedId: string | null }): ReactElement {
  const linked = node.activity.id === linkedId;
  const target = useLinkedTarget(linked);
  return (
    <li
      ref={target}
      id={activityElementId(node.activity.id)}
      tabIndex={-1}
      aria-current={linked ? 'location' : undefined}
      className={`grid gap-1 rounded-sm outline-none${linked ? ' bg-accent/60' : ''}`}
    >
      <span>
        <span className='font-medium'>{node.activity.title}</span>{' '}
        <span className='text-xs text-muted-foreground'>· {activityState(node.activity)}</span>
      </span>
      {node.activity.body !== '' && <p className='whitespace-pre-wrap text-xs'>{node.activity.body}</p>}
      {node.children.length > 0 && (
        <ul className='grid gap-1 border-l pl-3'>
          {node.children.map((child) => (
            <ActivityItem key={child.activity.id} node={child} linkedId={linkedId} />
          ))}
        </ul>
      )}
    </li>
  );
}

/** What the agent did during a turn, as a tree, every level shown. */
function ActivityTree({ turnId, linkedId }: { turnId: string; linkedId: string | null }): ReactElement {
  const { data: nodes = [], error, isLoading, mutate } = useActivityTree(turnId);
  if (error !== undefined) {
    return <LoadProblem what='what it did' error={error} onRetry={mutate} />;
  }
  if (nodes.length === 0) {
    return <p className='text-xs text-muted-foreground'>{isLoading ? 'Loading…' : 'It did nothing it recorded.'}</p>;
  }
  return (
    <ul aria-label='What it did' className='grid gap-2 text-sm'>
      {nodes.map((node) => (
        <ActivityItem key={node.activity.id} node={node} linkedId={linkedId} />
      ))}
    </ul>
  );
}

/**
 * One turn: how it ended, what it was asked, and what it did when opened. The turn holding the
 * activity the address links to starts open (its parent activities are always shown).
 */
function TurnItem({ turn, linkedId }: { turn: Turn; linkedId: string | null }): ReactElement {
  const [open, setOpen] = useState(linkedId !== null);
  return (
    <li className='grid gap-1 px-4 py-3 text-sm'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <span className={turn.status === 'failed' ? 'text-destructive' : ''}>{turnSummary(turn)}</span>
        <Button type='button' size='sm' variant='ghost' aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Hide' : 'What it did'}
        </Button>
      </div>
      {(turn.payload ?? '') !== '' && <p className='whitespace-pre-wrap text-muted-foreground'>{turn.payload}</p>}
      {open && <ActivityTree turnId={turn.id} linkedId={linkedId} />}
    </li>
  );
}

/**
 * The agent's most recent turns, newest first, each opening onto what it did. A link to one activity
 * (`?activity=<id>`) opens its turn, listed even when it is older than those shown, and scrolls to it.
 */
export function Turns({ agentId }: { agentId: string }): ReactElement {
  const { data: turns = [], error, isLoading, mutate } = useTurns(agentId);
  const linkedId = useLinkedId(ACTIVITY_PARAM);
  const { data: linked, isLoading: findingLinked } = useActivity(linkedId);
  const linkedTurn = turns.find(({ id }) => id === linked?.invocation_instance_id);
  const shown = turns.slice(0, SHOWN_TURNS);
  if (linkedTurn !== undefined && !shown.includes(linkedTurn)) {
    shown.push(linkedTurn);
  }
  const linkMissing = linkedId !== null && !findingLinked && !isLoading && error === undefined && linkedTurn === undefined;
  return (
    <div className='grid gap-3'>
      {error !== undefined && <LoadProblem what='the turns' error={error} onRetry={mutate} />}
      {linkMissing && (
        <p role='status' className='text-sm text-muted-foreground'>
          The linked activity is not one of this agent’s. It may have been deleted.
        </p>
      )}
      {error === undefined && turns.length === 0 && (
        <ListStatus loading={isLoading}>It has not taken a turn yet.</ListStatus>
      )}
      {turns.length > 0 && (
        <ul aria-label='Turns' className='divide-y rounded-md border'>
          {shown.map((turn) => {
            const holdsLink = turn === linkedTurn;
            // Keyed by whether it holds the link, so it opens when the link is found after it is shown.
            return (
              <TurnItem key={`${turn.id}${holdsLink ? '-linked' : ''}`} turn={turn} linkedId={holdsLink ? linkedId : null} />
            );
          })}
        </ul>
      )}
    </div>
  );
}
