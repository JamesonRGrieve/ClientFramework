// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type ReactNode, type SyntheticEvent, useCallback, useId, useState } from 'react';
import { type Entitlement, GuardedConflict, useClient, useEntitlement, useGuardedSave, writeProblem } from 'zephyrex';
import { Badge } from 'zephyrex/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import { SkeletonRows } from 'zephyrex/ui/skeleton';
import {
  giveSeat,
  type PlanProduct,
  priceOf,
  type Seat,
  SeatSchema,
  takeBackSeat,
  useProducts,
  useSeats,
} from './entitlementsApi';

const TAKE_BACK_FAILURE = 'The seat could not be taken back.';

/**
 * How the app takes payment for a product, e.g. `@zephyrex/payment`'s SquareCheckout with its
 * account. `done` is called once the purchase has gone through, so the plan is read again.
 */
export type Checkout = (product: PlanProduct, done: () => void) => ReactNode;

/** A limit's count in words: null is unlimited. */
export function limitText(count: number | null): string {
  return count === null ? 'Unlimited' : String(count);
}

/** The plan: its name, what it unlocks, and its limits. */
function PlanSummary({ entitlement }: { entitlement: Entitlement }): ReactElement {
  const limits = Object.entries(entitlement.limits).sort(([a], [b]) => a.localeCompare(b));
  return (
    <div className='grid gap-3'>
      <p className='flex flex-wrap items-center gap-2'>
        <span className='text-lg font-semibold'>{entitlement.plan}</span>
        {entitlement.via_seat_from !== null && entitlement.via_seat_from !== undefined && (
          <Badge variant='secondary'>Shared seat</Badge>
        )}
      </p>
      {entitlement.features.length > 0 && (
        <ul aria-label='Included' className='flex flex-wrap gap-2'>
          {entitlement.features.map((feature) => (
            <li key={feature}>
              <Badge variant='outline'>{feature}</Badge>
            </li>
          ))}
        </ul>
      )}
      {limits.length > 0 && (
        <dl aria-label='Limits' className='grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm'>
          {limits.map(([name, count]) => (
            <div key={name} className='contents'>
              <dt className='text-muted-foreground'>{name}</dt>
              <dd>{limitText(count)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** The seats the plan shares: who has each, taking one back, and giving one while any are left. */
function Seats({ entitlement, onChanged }: { entitlement: Entitlement; onChanged: () => Promise<unknown> }): ReactElement {
  const client = useClient();
  const id = useId();
  const seats = useSeats();
  const [userId, setUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const given = seats.data ?? [];
  const left = entitlement.seats - given.length;
  const write = (writing: Promise<unknown>, fallback: string, then?: () => void): void => {
    setBusy(true);
    void (async (): Promise<void> => {
      const failed = await writeProblem(writing, fallback);
      setProblem(failed);
      setBusy(false);
      if (failed === null) {
        then?.();
      }
      await Promise.all([seats.mutate(), onChanged()]);
    })();
  };
  const give = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const target = userId.trim();
    if (target === '') {
      setProblem('Enter the account to share with.');
      return;
    }
    write(giveSeat(client, target), 'The seat could not be given.', () => setUserId(''));
  };
  // A seat changed since the list was read is held as a conflict, taken back only when asked again.
  const takeBackGuarded = useGuardedSave(
    useCallback(async (seen: Seat): Promise<void> => takeBackSeat(client, seen), [client]),
    SeatSchema,
  );
  const takeBack = (seat: Seat): void => write(takeBackGuarded.save(seat, {}), TAKE_BACK_FAILURE);
  return (
    <section aria-labelledby={`${id}-seats`} className='grid gap-3'>
      <h3 id={`${id}-seats`} className='font-medium'>
        Seats: {String(given.length)} of {String(entitlement.seats)} given
      </h3>
      {seats.error !== undefined && (
        <LoadProblem what='your seats' error={seats.error} onRetry={async () => seats.mutate()} />
      )}
      {seats.error === undefined && given.length === 0 && (
        <ListStatus loading={seats.data === undefined}>No seats given yet.</ListStatus>
      )}
      {given.length > 0 && (
        <ul aria-label='Seats given' className='divide-y rounded-md border'>
          {given.map((seat) => (
            <li key={seat.id} className='flex flex-wrap items-center justify-between gap-2 p-3'>
              <span className='font-mono text-sm [overflow-wrap:anywhere]'>{seat.user_id}</span>
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={busy}
                aria-label={`Take back the seat from ${seat.user_id}`}
                onClick={() => takeBack(seat)}
              >
                Take back
              </Button>
            </li>
          ))}
        </ul>
      )}
      {left > 0 && (
        <form className='flex flex-wrap items-end gap-2' onSubmit={give} aria-label='Give a seat'>
          <div className='grid min-w-64 flex-1 gap-1.5'>
            <Label htmlFor={`${id}-user`}>Account ID</Label>
            <Input id={`${id}-user`} value={userId} onChange={(event) => setUserId(event.target.value)} />
          </div>
          <Button type='submit' disabled={busy}>
            Give a seat
          </Button>
        </form>
      )}
      <GuardedConflict
        action={takeBackGuarded}
        applyLabel='Take it back anyway'
        onResolve={(writing) => {
          write(writing, TAKE_BACK_FAILURE);
        }}
      />
      <ProblemText>{problem}</ProblemText>
    </section>
  );
}

/** What is for sale, each with its price, bought through the app's `checkout` when it has one. */
function Products({
  current,
  checkout,
  onBought,
}: {
  current: string;
  checkout: Checkout | undefined;
  onBought: () => Promise<unknown>;
}): ReactElement | null {
  const id = useId();
  const products = useProducts();
  const [buying, setBuying] = useState<string | null>(null);
  // A product bought for something (a group, a project) is bought where that thing is.
  const offered = (products.data ?? []).filter((product) => product.needs_subject !== true && product.plan !== current);
  if (products.error === undefined && products.data !== undefined && offered.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby={`${id}-products`} className='grid gap-3'>
      <h3 id={`${id}-products`} className='font-medium'>
        Upgrades
      </h3>
      {products.error !== undefined && (
        <LoadProblem what='what is for sale' error={products.error} onRetry={async () => products.mutate()} />
      )}
      {products.data === undefined && products.error === undefined && <SkeletonRows rows={2} label='Loading' />}
      {offered.length > 0 && (
        <ul aria-label='For sale' className='divide-y rounded-md border'>
          {offered.map((product) => (
            <li key={product.id} className='grid gap-3 p-3' aria-label={product.description}>
              <div className='flex flex-wrap items-center justify-between gap-2'>
                <span>
                  <span className='font-medium'>{product.description}</span>{' '}
                  <span className='text-muted-foreground'>{priceOf(product)}</span>
                </span>
                {checkout !== undefined && buying !== product.id && (
                  <Button type='button' size='sm' onClick={() => setBuying(product.id)}>
                    Buy
                  </Button>
                )}
              </div>
              {checkout !== undefined &&
                buying === product.id &&
                checkout(product, () => {
                  setBuying(null);
                  void onBought();
                })}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The signed-in account's plan and the seats it shares: what the plan unlocks and allows, who
 * has a seat, and what it can be upgraded to. A seat-holder sees the plan they were given and no
 * seats of their own to share.
 */
export function PlanSeats({ checkout }: { checkout?: Checkout }): ReactElement {
  const entitlement = useEntitlement();
  const plan = entitlement.data;
  const shared = plan?.via_seat_from !== null && plan?.via_seat_from !== undefined;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Plan and seats</CardTitle>
        <CardDescription>What your plan unlocks, its limits, and who you share it with.</CardDescription>
      </CardHeader>
      <CardContent className='grid gap-6'>
        {entitlement.error !== undefined && (
          <LoadProblem what='your plan' error={entitlement.error} onRetry={async () => entitlement.mutate()} />
        )}
        {plan === undefined && entitlement.error === undefined && <SkeletonRows rows={2} label='Loading' />}
        {plan !== undefined && <PlanSummary entitlement={plan} />}
        {plan !== undefined && !shared && plan.seats > 0 && (
          <Seats entitlement={plan} onChanged={async () => entitlement.mutate()} />
        )}
        {plan !== undefined && !shared && (
          <Products current={plan.plan} checkout={checkout} onBought={async () => entitlement.mutate()} />
        )}
      </CardContent>
    </Card>
  );
}
