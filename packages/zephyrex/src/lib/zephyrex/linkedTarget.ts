// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation.js';
import { type RefCallback, useCallback, useEffect, useRef } from 'react';

/** The query parameter of a link to one message: `?message=<id>` on its conversation's page. */
export const MESSAGE_PARAM = 'message';
/** The query parameter of a link to one activity: `?activity=<id>` on its agent's page. */
export const ACTIVITY_PARAM = 'activity';

export type LinkParam = typeof MESSAGE_PARAM | typeof ACTIVITY_PARAM;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** The element id of a message or an activity, for a link or a script to find it by. */
export const messageElementId = (messageId: string): string => `message-${messageId}`;
export const activityElementId = (activityId: string): string => `activity-${activityId}`;

/** `path` with `?<param>=<id>`: a link that opens the page at one message or activity. */
export const linkTo = (path: string, param: LinkParam, id: string): string =>
  `${path}?${param}=${encodeURIComponent(id)}`;

/**
 * The id the address links to under `param`, or null. A link names one target: when it names both a
 * message and an activity, the message wins, and the activity is taken out of the address.
 */
export function useLinkedId(param: LinkParam): string | null {
  const query = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const message = query.get(MESSAGE_PARAM);
  const both = message !== null && query.has(ACTIVITY_PARAM);

  useEffect(() => {
    if (!both) {
      return;
    }
    const kept = new URLSearchParams(query.toString());
    kept.delete(ACTIVITY_PARAM);
    router.replace(`${pathname}?${kept.toString()}`);
  }, [both, query, router, pathname]);

  if (param === ACTIVITY_PARAM) {
    return both ? null : query.get(ACTIVITY_PARAM);
  }
  return message;
}

/**
 * A ref for an item a link may point at. While `linked` is true, the item is scrolled to the middle
 * of the view and given focus, once, as soon as it is on the page: smoothly, unless the user asks
 * for less motion. The item needs `tabIndex={-1}` to take the focus.
 */
export function useLinkedTarget(linked: boolean): RefCallback<HTMLElement> {
  const shown = useRef(false);
  return useCallback(
    (element: HTMLElement | null) => {
      if (!linked || element === null || shown.current) {
        return;
      }
      shown.current = true;
      const smooth = !window.matchMedia(REDUCED_MOTION).matches;
      element.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
      element.focus({ preventScroll: true });
    },
    [linked],
  );
}
