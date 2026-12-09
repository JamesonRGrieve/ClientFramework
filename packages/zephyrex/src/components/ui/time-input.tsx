// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type KeyboardEvent as ReactKeyboardEvent, type ReactElement, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

/** A time of day: hour 0 to 23 and minute 0 to 59. */
export interface TimeOfDay {
  hour: number;
  minute: number;
}

const STORED = /^(\d{2}):(\d{2})$/u;
const HOURS = 24;
const HALF_DAY = 12;
const MINUTES = 60;
const PAD = 2;
const TENS = 10;

const pad = (value: number): string => String(value).padStart(PAD, '0');

/** A stored time read back: 'HH:MM' on the 24-hour clock. Anything else is null. */
export function parseTime(value: string | null | undefined): TimeOfDay | null {
  const match = STORED.exec(value ?? '');
  if (match === null) {
    return null;
  }
  const [, hour = '', minute = ''] = match;
  const time = { hour: Number(hour), minute: Number(minute) };
  return time.hour < HOURS && time.minute < MINUTES ? time : null;
}

/** A time as it is stored: 'HH:MM' on the 24-hour clock, as a native time input gives it. */
export function formatTime({ hour, minute }: TimeOfDay): string {
  return `${pad(hour)}:${pad(minute)}`;
}

/** The hour on a 12-hour clock, 1 to 12. */
const twelve = (hour: number): number => hour % HALF_DAY || HALF_DAY;

/**
 * A stored time as the app says it, whatever the browser's locale: "14:05" on the 24-hour clock,
 * "2:05 pm" on the 12-hour one; '' if unreadable.
 */
export function timeText(value: string | null | undefined, hour12 = false): string {
  const time = parseTime(value);
  if (time === null) {
    return '';
  }
  return hour12 ? `${twelve(time.hour)}:${pad(time.minute)} ${time.hour < HALF_DAY ? 'am' : 'pm'}` : formatTime(time);
}

type Period = 'am' | 'pm';
type Part = 'hour' | 'minute' | 'period';

/** The parts as shown: the hour on the clock in use, and am or pm on the 12-hour clock. */
interface Draft {
  hour: number | null;
  minute: number | null;
  period: Period | null;
}

function draftOf(value: string, hour12: boolean): Draft {
  const time = parseTime(value);
  if (time === null) {
    return { hour: null, minute: null, period: null };
  }
  return hour12
    ? { hour: twelve(time.hour), minute: time.minute, period: time.hour < HALF_DAY ? 'am' : 'pm' }
    : { hour: time.hour, minute: time.minute, period: null };
}

/** What a draft stores: 'HH:MM', or '' while a part is missing. */
function storedOf({ hour, minute, period }: Draft, hour12: boolean): string {
  if (hour === null || minute === null || (hour12 && period === null)) {
    return '';
  }
  const hour24 = hour12 ? (hour % HALF_DAY) + (period === 'pm' ? HALF_DAY : 0) : hour;
  return formatTime({ hour: hour24, minute });
}

/** am as 0 and pm as 1, the half of the day's spin-button value. */
function periodIndex(period: Period | null): number | null {
  if (period === null) {
    return null;
  }
  return period === 'am' ? 0 : 1;
}

/** The lowest and highest hour on the clock in use. */
const hourRange = (hour12: boolean): [number, number] => (hour12 ? [1, HALF_DAY] : [0, HOURS - 1]);

/** `value` moved one place up or down within [min, max], wrapping round. */
function wrapStep(value: number, up: boolean, min: number, max: number): number {
  if (up) {
    return value >= max ? min : value + 1;
  }
  return value <= min ? max : value - 1;
}

/** The next minute on the step's grid, up or down, wrapping round the hour. */
function stepMinute(minute: number, up: boolean, step: number): number {
  if (up) {
    const above = (Math.floor(minute / step) + 1) * step;
    return above >= MINUTES ? 0 : above;
  }
  const below = minute % step === 0 ? minute - step : minute - (minute % step);
  return below < 0 ? Math.floor((MINUTES - 1) / step) * step : below;
}

/** What one typed digit does to a part: its new value (null keeps the old) and whether the part is now full. */
interface Typed {
  value: number | null;
  full: boolean;
}

/**
 * A digit typed into a part whose values run from `min` to `max`, after `first` (the digit already
 * waiting there, if any). A second digit, or a first that no second could follow (a 3 in the hours
 * of the 24-hour clock), fills the part.
 */
function typeInto(first: number | null, digit: number, min: number, max: number): Typed {
  const fits = (candidate: number): boolean => candidate >= min && candidate <= max;
  if (first === null) {
    return { value: fits(digit) ? digit : null, full: digit * TENS > max };
  }
  const both = first * TENS + digit;
  if (fits(both)) {
    return { value: both, full: true };
  }
  return { value: fits(digit) ? digit : null, full: true };
}

/** The limits the keys move a part within. */
interface Limits {
  minHour: number;
  maxHour: number;
  lastMinute: number;
  step: number;
}

/** The half of the day a key gives, or undefined for a key that doesn't set it. */
function periodFor(key: string, period: Period | null): Period | undefined {
  switch (key) {
    case 'Home':
    case 'a':
    case 'A':
      return 'am';
    case 'End':
    case 'p':
    case 'P':
      return 'pm';
    case 'ArrowUp':
    case 'ArrowDown':
      return period === 'am' ? 'pm' : 'am';
    default:
      return undefined;
  }
}

/**
 * A part's value after a key that sets or steps it: Backspace or Delete clears it, Home and End go to
 * its ends, Up and Down step it (an empty part going to its first value up and its last down). Undefined
 * for any other key.
 */
function keyedValue(key: string, part: Part, draft: Draft, limits: Limits): Draft[Part] | undefined {
  if (key === 'Backspace' || key === 'Delete') {
    return null;
  }
  if (part === 'period') {
    return periodFor(key, draft.period);
  }
  const [min, max] = part === 'hour' ? [limits.minHour, limits.maxHour] : [0, limits.lastMinute];
  const now = draft[part];
  if (key === 'Home' || key === 'End') {
    return key === 'Home' ? min : max;
  }
  if (key !== 'ArrowUp' && key !== 'ArrowDown') {
    return undefined;
  }
  const up = key === 'ArrowUp';
  if (now === null) {
    return up ? min : max;
  }
  return part === 'hour' ? wrapStep(now, up, min, max) : stepMinute(now, up, limits.step);
}

/** Keys that move between parts, and which way. */
const MOVES: Partial<Record<string, number>> = { ArrowLeft: -1, ArrowRight: 1, ':': 1 };
const DIGIT = /^\d$/u;

const FIELD =
  'flex h-(--control-h) w-full min-w-0 items-center rounded-md border border-input bg-background px-3 py-(--control-py) text-sm ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 data-invalid:border-destructive';
const PART =
  'rounded-sm px-0.5 tabular-nums outline-hidden focus:bg-accent focus:text-accent-foreground aria-disabled:pointer-events-none';
const EMPTY = '--';

export interface TimeInputProps {
  /** The time, 'HH:MM' on the 24-hour clock, or '' for none. */
  value: string;
  /** Called with the new 'HH:MM', or '' once a part is cleared or while one is still missing. */
  onChange: (value: string) => void;
  /** The 12-hour clock (1 to 12 and am or pm) when true; 00 to 23 when false. The browser's locale plays no part. */
  hour12?: boolean;
  /** Minutes the arrow keys move by; typed minutes are taken as they are. 1 by default. */
  minuteStep?: number;
  /** The id of the element naming the field. Give this or `label`. */
  labelledBy?: string;
  /** The field's name, when no element on the page names it. */
  label?: string;
  disabled?: boolean;
  required?: boolean;
  /** Marks the field as holding an invalid answer. */
  invalid?: boolean;
  className?: string;
}

/**
 * A time of day that follows the app's 12- or 24-hour choice, not the browser's locale. It stores
 * 'HH:MM' on the 24-hour clock, the same as a native time input. One labelled group of parts (hour,
 * minute, and am or pm on the 12-hour clock), each a spin button: type digits (the next part follows
 * once a part is full), Up and Down step it (minutes by `minuteStep`), Home and End go to its ends,
 * Left and Right or Tab move between parts, Backspace clears it, and a or p sets the half of the day.
 * Each part's value text is the whole time once it is complete ("2:05 pm", "14:05"), so a screen
 * reader says the time on every change.
 */
export function TimeInput({
  value,
  onChange,
  hour12 = false,
  minuteStep = 1,
  labelledBy,
  label,
  disabled = false,
  required = false,
  invalid = false,
  className,
}: TimeInputProps): ReactElement {
  const [draft, setDraft] = useState(() => draftOf(value, hour12));
  // A new value from outside, or a change of clock, replaces the draft; the draft's own value doesn't.
  const [seen, setSeen] = useState({ value, hour12 });
  if (seen.value !== value || seen.hour12 !== hour12) {
    setSeen({ value, hour12 });
    if (seen.hour12 !== hour12 || value !== storedOf(draft, hour12)) {
      setDraft(draftOf(value, hour12));
    }
  }
  const step = Number.isInteger(minuteStep) && minuteStep >= 1 && minuteStep < MINUTES ? minuteStep : 1;
  const parts: Part[] = hour12 ? ['hour', 'minute', 'period'] : ['hour', 'minute'];
  const refs = useRef<Partial<Record<Part, HTMLSpanElement | null>>>({});
  /** The digit typed into a part so far, waiting for a second. */
  const typed = useRef<{ part: Part; digit: number } | null>(null);

  const commit = (next: Draft): void => {
    setDraft(next);
    const stored = storedOf(next, hour12);
    if (stored !== value) {
      onChange(stored);
    }
  };
  const focusBeside = (part: Part, offset: number): void => {
    const index = parts.indexOf(part) + offset;
    const next = index >= 0 ? parts.at(index) : undefined;
    if (next !== undefined) {
      refs.current[next]?.focus();
    }
  };

  const [minHour, maxHour] = hourRange(hour12);
  const limits: Limits = { minHour, maxHour, lastMinute: Math.floor((MINUTES - 1) / step) * step, step };

  const typeDigit = (part: 'hour' | 'minute', digit: number): void => {
    const first = typed.current?.part === part ? typed.current.digit : null;
    const [min, max] = part === 'hour' ? [minHour, maxHour] : [0, MINUTES - 1];
    const { value: typedValue, full } = typeInto(first, digit, min, max);
    // A first digit waits for a second (a 0 on the 12-hour clock is no hour yet, so it only waits).
    typed.current = full ? null : { part, digit };
    if (typedValue !== null) {
      commit({ ...draft, [part]: typedValue });
    }
    if (full) {
      focusBeside(part, 1);
    }
  };

  const onKeyDown = (part: Part, event: ReactKeyboardEvent<HTMLSpanElement>): void => {
    if (disabled) {
      return;
    }
    const { key } = event;
    const keyed = keyedValue(key, part, draft, limits);
    const move = MOVES[key];
    if (part !== 'period' && DIGIT.test(key)) {
      typeDigit(part, Number(key));
    } else if (keyed !== undefined) {
      typed.current = null;
      commit({ ...draft, [part]: keyed });
    } else if (move !== undefined) {
      typed.current = null;
      focusBeside(part, move);
    } else {
      return;
    }
    event.preventDefault();
  };

  const whole = timeText(storedOf(draft, hour12), hour12);
  const hourShown = hour12 ? String : pad;
  const shown: Record<Part, string> = {
    hour: draft.hour === null ? EMPTY : hourShown(draft.hour),
    minute: draft.minute === null ? EMPTY : pad(draft.minute),
    period: draft.period ?? EMPTY,
  };
  const spin: Record<Part, { name: string; min: number; max: number; now: number | null }> = {
    hour: { name: 'Hours', min: minHour, max: maxHour, now: draft.hour },
    minute: { name: 'Minutes', min: 0, max: MINUTES - 1, now: draft.minute },
    period: { name: 'AM or PM', min: 0, max: 1, now: periodIndex(draft.period) },
  };

  return (
    <fieldset
      aria-labelledby={labelledBy}
      aria-label={labelledBy === undefined ? label : undefined}
      aria-disabled={disabled || undefined}
      data-invalid={invalid || undefined}
      className={cn(FIELD, className)}
    >
      {parts.map((part, index) => {
        const { name, min, max, now } = spin[part];
        const empty = now === null;
        return (
          <span key={part} className='flex items-center'>
            {part === 'minute' && (
              <span aria-hidden='true' className='px-0.5'>
                :
              </span>
            )}
            {part === 'period' && <span aria-hidden='true' className='w-1' />}
            {/* biome-ignore lint/a11y/useSemanticElements: a segmented time needs one WAI-ARIA spinbutton per part; a native number input cannot show the empty dashes, the padded minutes or the am/pm part. */}
            <span
              ref={(element) => {
                refs.current[part] = element;
              }}
              role='spinbutton'
              tabIndex={disabled ? -1 : 0}
              aria-label={name}
              aria-valuemin={min}
              aria-valuemax={max}
              aria-valuenow={now ?? undefined}
              aria-valuetext={whole !== '' ? whole : empty ? 'empty' : shown[part]}
              aria-disabled={disabled || undefined}
              aria-required={required || undefined}
              aria-invalid={invalid || undefined}
              className={cn(PART, empty && 'text-muted-foreground', index === 0 && '-ml-0.5')}
              onKeyDown={(event) => onKeyDown(part, event)}
              onBlur={() => {
                typed.current = null;
              }}
            >
              {shown[part]}
            </span>
          </span>
        );
      })}
    </fieldset>
  );
}
