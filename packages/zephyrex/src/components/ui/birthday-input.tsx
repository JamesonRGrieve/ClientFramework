// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, useId, useState } from 'react';
import { cn } from '@/lib/utils';

/** A birthday: a month and day, and the year when it is known. */
export interface Birthday {
  year: number | null;
  /** 1 to 12. */
  month: number;
  /** 1 to 31, and within the month. */
  day: number;
}

const FULL = /^(\d{4})-(\d{2})-(\d{2})$/u;
/** ISO 8601's year-less form: --MM-DD. */
const YEARLESS = /^--(\d{2})-(\d{2})$/u;
const MONTHS = 12;
/** A leap year, so 29 February stands when the year is not known. */
const ANY_YEAR = 2000;
const YEAR_DIGITS = 4;
const PAD = 2;

const pad = (value: number, width: number): string => String(value).padStart(width, '0');

/** The days in a month of a year (of a leap year when the year is not known). */
function daysIn(month: number, year: number | null): number {
  return new Date(Date.UTC(year ?? ANY_YEAR, month, 0)).getUTCDate();
}

function isBirthday({ year, month, day }: Birthday): boolean {
  const wholes = [month, day, ...(year === null ? [] : [year])].every(Number.isInteger);
  return wholes && month >= 1 && month <= MONTHS && day >= 1 && day <= daysIn(month, year) && (year === null || year >= 1);
}

/**
 * A stored birthday read back: `YYYY-MM-DD`, or `--MM-DD` without a year. Anything else, an
 * impossible day included, is null.
 */
export function parseBirthday(value: string | null | undefined): Birthday | null {
  if (value === null || value === undefined) {
    return null;
  }
  const full = FULL.exec(value);
  const yearless = full === null ? YEARLESS.exec(value) : null;
  let parsed: Birthday | null = null;
  if (full !== null) {
    const [, year = '', month = '', day = ''] = full;
    parsed = { year: Number(year), month: Number(month), day: Number(day) };
  } else if (yearless !== null) {
    const [, month = '', day = ''] = yearless;
    parsed = { year: null, month: Number(month), day: Number(day) };
  }
  return parsed !== null && isBirthday(parsed) ? parsed : null;
}

/** A birthday as it is stored: `YYYY-MM-DD`, or `--MM-DD` without a year. */
export function formatBirthday({ year, month, day }: Birthday): string {
  const monthDay = `${pad(month, PAD)}-${pad(day, PAD)}`;
  return year === null ? `--${monthDay}` : `${pad(year, YEAR_DIGITS)}-${monthDay}`;
}

/** A stored birthday in words for `locale`: "14 March 1990", or "14 March" without a year; '' if unreadable. */
export function birthdayText(value: string | null | undefined, locale?: string): string {
  const birthday = parseBirthday(value);
  if (birthday === null) {
    return '';
  }
  const date = new Date(Date.UTC(birthday.year ?? ANY_YEAR, birthday.month - 1, birthday.day));
  const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', timeZone: 'UTC' };
  if (birthday.year !== null) {
    options.year = 'numeric';
  }
  return new Intl.DateTimeFormat(locale, options).format(date);
}

/** Whole years old on `on` (a local date), or null without a year or for an unreadable birthday. */
export function birthdayAge(value: string | null | undefined, on: Date = new Date()): number | null {
  const birthday = parseBirthday(value);
  if (birthday === null) {
    return null;
  }
  const { year } = birthday;
  if (year === null) {
    return null;
  }
  const month = on.getMonth() + 1;
  const hadBirthday = month > birthday.month || (month === birthday.month && on.getDate() >= birthday.day);
  return on.getFullYear() - year - (hadBirthday ? 0 : 1);
}

/** The month names for `locale`, January first. */
function monthNames(locale: string | undefined): string[] {
  const format = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' });
  return Array.from({ length: MONTHS }, (_, index) => format.format(new Date(Date.UTC(ANY_YEAR, index, 1))));
}

interface Draft {
  month: string;
  day: string;
  year: string;
}

function draftOf(value: string): Draft {
  const birthday = parseBirthday(value);
  return birthday === null
    ? { month: '', day: '', year: '' }
    : {
        month: String(birthday.month),
        day: String(birthday.day),
        year: birthday.year === null ? '' : String(birthday.year),
      };
}

/** What a draft stores: the birthday it makes, or '' while it is incomplete or impossible. */
function storedValue({ month, day, year }: Draft): string {
  if (month === '' || day.trim() === '' || !/^\d*$/u.test(year.trim())) {
    return '';
  }
  const trimmedYear = year.trim();
  if (trimmedYear !== '' && trimmedYear.length !== YEAR_DIGITS) {
    return '';
  }
  const birthday: Birthday = {
    month: Number(month),
    day: Number(day),
    year: trimmedYear === '' ? null : Number(trimmedYear),
  };
  return isBirthday(birthday) ? formatBirthday(birthday) : '';
}

const LABEL = 'text-xs text-muted-foreground';
const FIELD =
  'h-9 rounded-md border border-input bg-transparent px-3 text-base shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive sm:text-sm';

/**
 * A birthday: a month and a day, and the year if it is known. It stores one string, `YYYY-MM-DD`
 * or ISO's year-less `--MM-DD`, and gives `onChange` '' while the parts don't yet make a real day
 * (31 April, or 29 February in a year that has none). A group named by `labelledBy`, each part with
 * its own label.
 */
export function BirthdayInput({
  value,
  onChange,
  labelledBy,
  locale,
  disabled = false,
  className,
}: {
  /** The stored birthday, or '' for none. */
  value: string;
  onChange: (value: string) => void;
  /** The id of the field's label, which names the group. */
  labelledBy: string;
  /** The month names' language; the browser's own by default. */
  locale?: string | undefined;
  disabled?: boolean;
  className?: string | undefined;
}): ReactElement {
  const ids = { month: useId(), day: useId(), year: useId() };
  const [draft, setDraft] = useState(() => draftOf(value));
  // What the parts last emitted: a different value from outside (a reset, another record) replaces them.
  const [emitted, setEmitted] = useState(value);
  if (value !== emitted) {
    setEmitted(value);
    setDraft(draftOf(value));
  }
  const change = (part: keyof Draft, text: string): void => {
    const next = { ...draft, [part]: text };
    setDraft(next);
    const stored = storedValue(next);
    setEmitted(stored);
    onChange(stored);
  };
  const dayOutOfRange = draft.month !== '' && draft.day !== '' && storedValue(draft) === '' && /^\d+$/u.test(draft.day);
  const names = monthNames(locale);
  return (
    <fieldset aria-labelledby={labelledBy} className={cn('flex min-w-0 flex-wrap items-end gap-2', className)}>
      <div className='grid gap-1'>
        <label htmlFor={ids.month} className={LABEL}>
          Month
        </label>
        <select
          id={ids.month}
          className={FIELD}
          value={draft.month}
          disabled={disabled}
          onChange={(event) => change('month', event.target.value)}
        >
          <option value=''>—</option>
          {names.map((name, index) => (
            <option key={name} value={String(index + 1)}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className='grid gap-1'>
        <label htmlFor={ids.day} className={LABEL}>
          Day
        </label>
        <input
          id={ids.day}
          className={cn(FIELD, 'w-20')}
          inputMode='numeric'
          type='number'
          min={1}
          max={
            draft.month === ''
              ? undefined
              : daysIn(Number(draft.month), draft.year.length === YEAR_DIGITS ? Number(draft.year) : null)
          }
          value={draft.day}
          disabled={disabled}
          aria-invalid={dayOutOfRange}
          onChange={(event) => change('day', event.target.value)}
        />
      </div>
      <div className='grid gap-1'>
        <label htmlFor={ids.year} className={LABEL}>
          Year (if known)
        </label>
        <input
          id={ids.year}
          className={cn(FIELD, 'w-24')}
          inputMode='numeric'
          autoComplete='bday-year'
          maxLength={YEAR_DIGITS}
          value={draft.year}
          disabled={disabled}
          onChange={(event) => change('year', event.target.value)}
        />
      </div>
    </fieldset>
  );
}
