'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later

import { getCookie, setCookie } from 'cookies-next/client';
import { useCallback, useEffect, useState } from 'react';
import { cookieDomainOptions } from '@/lib/zephyrex/cookies';

const MS_PER_DAY = 86_400_000;
const DAYS_PER_YEAR = 365;
const COOKIE_MAX_AGE_MS = DAYS_PER_YEAR * MS_PER_DAY;

// Module-level, so a caller that passes neither gets the same functions every render and the effect
// below runs only when the choice changes, not on every render.
const unchanged = (value: string): string => value;
const always = (): boolean => true;

interface CookiePreferenceOptions {
  cookieName: string;
  defaults: string[];
  initialValue?: string;
  target?: 'body' | 'html';
  normalize?: (value: string) => string;
  shouldAddClass?: (value: string) => boolean;
}

interface CookiePreferenceResult {
  options: string[];
  current: string;
  setCurrent: (value: string) => void;
}

/**
 * A choice among `defaults`, kept in a cookie and shown as a class on the body or html element.
 * The cookie is the browser's to change, so a value that is not one of the options is ignored: it
 * would otherwise become a class (one with a space throws in classList.add). Setting a value that is
 * not an option changes nothing.
 */
export function useCookiePreference({
  cookieName,
  defaults,
  initialValue,
  target = 'body',
  normalize = unchanged,
  shouldAddClass = always,
}: CookiePreferenceOptions): CookiePreferenceResult {
  const [options] = useState(() => Array.from(new Set([...defaults])));

  const [current, setCurrentRaw] = useState(() => {
    const stored = getCookie(cookieName);
    const chosen = stored === undefined ? undefined : normalize(stored);
    if (chosen !== undefined && options.includes(chosen)) {
      return chosen;
    }
    return normalize(initialValue ?? defaults.at(0) ?? '');
  });

  const setCurrent = useCallback(
    (value: string) => {
      const normalized = normalize(value);
      if (options.includes(normalized)) {
        setCurrentRaw(normalized);
      }
    },
    [normalize, options],
  );

  useEffect(() => {
    const el = target === 'html' ? document.documentElement : document.body;
    el.classList.remove(...options);

    if (shouldAddClass(current)) {
      el.classList.add(current);
    }

    setCookie(cookieName, current, {
      expires: new Date(Date.now() + COOKIE_MAX_AGE_MS),
      ...cookieDomainOptions(),
    });
  }, [current, options, cookieName, target, shouldAddClass]);

  return { options, current, setCurrent };
}
