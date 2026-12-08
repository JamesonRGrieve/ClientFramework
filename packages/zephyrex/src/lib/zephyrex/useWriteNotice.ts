// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback, useMemo, useState } from 'react';
import { ApiError, isAbortError } from './client';
import type { NoticeTone } from '@/components/ui/problem-text';

export interface WriteNotice {
  /** What to show now; spreads into `<ProblemText {...notice} />`. */
  notice: { children: string | null; tone: NoticeTone };
  /**
   * The problems of the last failed write, by field, for a form to show beside each: a value
   * already in use (a unique clash) or a missing one, when the server named the columns. Empty
   * otherwise; cleared by `clear`, `say` and the next settled write.
   */
  fields: Readonly<Record<string, string>>;
  /** Shows `text`, a problem (`alert`, the default) or an outcome (`status`). */
  say: (text: string, tone?: NoticeTone) => void;
  clear: () => void;
  /**
   * Reports a guarded write (`useGuardedSave`'s `save` or `resolve`):
   * - once it lands, shows `landed` as a status, or calls it when it is a function (a redirect);
   * - when it is refused as stale (false), clears the notice, since the conflict panel says why;
   * - when it fails, shows the error's message, or `failure` when it has none, as an alert, and
   *   the problems it names per field in `fields`. A delete of a row others still refer to reads
   *   as a plain "still in use" message.
   */
  settle: (writing: Promise<boolean>, landed: string | (() => void), failure: string) => Promise<void>;
}

const SILENT: WriteNotice['notice'] = { children: null, tone: 'alert' };
const NO_FIELDS: WriteNotice['fields'] = {};

/** The one-sentence notice beside a form or control, and how its guarded writes are reported. */
export function useWriteNotice(): WriteNotice {
  const [notice, setNotice] = useState(SILENT);
  const [fields, setFields] = useState(NO_FIELDS);

  const say = useCallback((text: string, tone: NoticeTone = 'alert'): void => {
    setNotice({ children: text, tone });
    setFields(NO_FIELDS);
  }, []);
  const clear = useCallback((): void => {
    setNotice(SILENT);
    setFields(NO_FIELDS);
  }, []);

  const settle = useCallback(
    async (writing: Promise<boolean>, landed: string | (() => void), failure: string): Promise<void> => {
      let written: boolean;
      try {
        written = await writing;
      } catch (error) {
        // A write its caller cancelled did not fail: there is nothing to tell the user.
        if (isAbortError(error)) {
          return;
        }
        say(error instanceof Error && error.message !== '' ? error.message : failure);
        if (error instanceof ApiError) {
          setFields(error.fieldErrors);
        }
        return;
      }
      if (!written) {
        clear();
      } else if (typeof landed === 'string') {
        say(landed, 'status');
      } else {
        clear();
        landed();
      }
    },
    [say, clear],
  );

  return useMemo(() => ({ notice, fields, say, clear, settle }), [notice, fields, say, clear, settle]);
}
