// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

const MINUTE_MS = 60_000;

/** The time now in `zone` (an IANA id) for `locale`, as "14:05"; null if the zone is unknown. */
export function timeIn(zone: string, now: Date, locale?: string): string | null {
  try {
    return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone: zone }).format(now);
  } catch {
    // RangeError: an id this browser's time zone data doesn't know.
    return null;
  }
}

/**
 * The time now in a chosen time zone, to sit beside a zone picker ("Europe/Paris · 14:05 there"),
 * so the person can see they picked the right one. It keeps time, changing on the minute. An
 * unknown or empty zone shows nothing.
 */
export function ZoneTime({
  zone,
  locale,
  className,
}: {
  /** An IANA time zone id: 'America/Edmonton'. */
  zone: string | null | undefined;
  locale?: string | undefined;
  className?: string | undefined;
}): ReactElement | null {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = (): void => {
      setNow(new Date());
      timer = setTimeout(tick, MINUTE_MS - (Date.now() % MINUTE_MS));
    };
    timer = setTimeout(tick, MINUTE_MS - (Date.now() % MINUTE_MS));
    return () => clearTimeout(timer);
  }, []);
  const time = zone === null || zone === undefined || zone === '' ? null : timeIn(zone, now, locale);
  if (time === null) {
    return null;
  }
  return (
    <span className={cn('text-sm text-muted-foreground tabular-nums', className)}>
      {/* The server's minute can differ from the browser's at hydration; the next tick corrects it. */}
      <time dateTime={now.toISOString()} suppressHydrationWarning>
        {time}
      </time>{' '}
      there now
    </span>
  );
}
