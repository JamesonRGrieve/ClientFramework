// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Check, ChevronsUpDown } from 'lucide-react';
import { type ReactElement, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/** The longest tag the server keeps. */
const MAX_TAG = 35;
const LANGUAGE = /^[A-Za-z]{2,3}$/u;
const SCRIPT = /^[A-Za-z]{4}$/u;
/** Two letters or three digits (es-419). */
const REGION = /^(?:[A-Za-z]{2}|\d{3})$/u;
/** Five to eight letters or digits, or a digit and three. */
const VARIANT = /^(?:[A-Za-z\d]{5,8}|\d[A-Za-z\d]{3})$/u;

/**
 * What the server accepts: language[-Script][-REGION][-variant…], ASCII, no extensions. Read subtag
 * by subtag, so no pattern backtracks over the whole tag.
 */
function wellFormed(tag: string): boolean {
  const subtags = tag.split('-');
  let at = 0;
  if (!LANGUAGE.test(subtags[at] ?? '')) {
    return false;
  }
  at += 1;
  if (SCRIPT.test(subtags[at] ?? '')) {
    at += 1;
  }
  if (REGION.test(subtags[at] ?? '')) {
    at += 1;
  }
  return subtags.slice(at).every((subtag) => VARIANT.test(subtag));
}

/**
 * A language tag as the server stores it (BCP 47, canonical case: en, en-CA, zh-Hant-TW, es-419),
 * or null for anything it would refuse with a 422: underscores, -u- or -x- extensions, non-ASCII,
 * whitespace, over 35 characters, or free text.
 */
export function canonicalLanguage(tag: string): string | null {
  if (tag.length > MAX_TAG || !wellFormed(tag)) {
    return null;
  }
  try {
    const [canonical = ''] = Intl.getCanonicalLocales(tag);
    return wellFormed(canonical) ? canonical : null;
  } catch {
    return null;
  }
}

/** A choice of languages to offer: the widely used ones and the main regional forms. */
export const COMMON_LANGUAGES: readonly string[] = [
  'ar',
  'bn',
  'cs',
  'da',
  'de',
  'el',
  'en',
  'en-AU',
  'en-CA',
  'en-GB',
  'en-US',
  'es',
  'es-419',
  'es-ES',
  'fa',
  'fi',
  'fr',
  'fr-CA',
  'fr-FR',
  'he',
  'hi',
  'hu',
  'id',
  'it',
  'ja',
  'ko',
  'ms',
  'nb',
  'nl',
  'pl',
  'pt',
  'pt-BR',
  'pt-PT',
  'ro',
  'ru',
  'sv',
  'sw',
  'ta',
  'th',
  'tl',
  'tr',
  'uk',
  'ur',
  'vi',
  'zh-Hans',
  'zh-Hant',
];

/** A tag's name in `locale` ("French (Canada)"), or the tag itself when the browser can't name it. */
export function languageName(tag: string, locale?: string): string {
  try {
    return new Intl.DisplayNames(locale === undefined ? undefined : [locale], { type: 'language' }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

/**
 * A searchable single choice of language, named in the person's own language, storing a BCP 47 tag
 * in canonical case (`null` for none). It offers only tags the server accepts. A stored value from
 * before the server checked tags is shown as it is, and stays selectable, rather than blanked.
 */
export function LanguagePicker({
  value,
  onChange,
  labelledBy,
  languages = COMMON_LANGUAGES,
  locale,
  disabled = false,
  className,
}: {
  value: string | null;
  onChange: (tag: string | null) => void;
  /** The id of the field's label. */
  labelledBy: string;
  /** The tags to offer; any the server would refuse are left out. */
  languages?: readonly string[];
  /** The language the names are written in; the browser's own by default. */
  locale?: string | undefined;
  disabled?: boolean;
  className?: string | undefined;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const offered = [...new Set(languages.map(canonicalLanguage).filter((tag): tag is string => tag !== null))];
  const options = offered.map((tag) => ({ tag, name: languageName(tag, locale) }));
  // An older stored value the list doesn't hold, valid or not: first, under its own words.
  if (value !== null && value !== '' && !offered.includes(value)) {
    options.unshift({ tag: value, name: canonicalLanguage(value) === null ? value : languageName(value, locale) });
  }
  const chosen = options.find((option) => option.tag === value);
  const choose = (tag: string | null): void => {
    onChange(tag);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type='button'
          variant='outline'
          role='combobox'
          aria-expanded={open}
          aria-labelledby={labelledBy}
          disabled={disabled}
          className={cn('w-full justify-between font-normal sm:w-72', className)}
        >
          <span className={cn('truncate', chosen === undefined && 'text-muted-foreground')}>
            {chosen?.name ?? 'Choose a language'}
          </span>
          <ChevronsUpDown aria-hidden='true' className='size-4 shrink-0 opacity-50' />
        </Button>
      </PopoverTrigger>
      <PopoverContent className='w-(--radix-popover-trigger-width) p-0' align='start'>
        <Command>
          <CommandInput placeholder='Search languages' />
          <CommandList>
            <CommandEmpty>No language matches.</CommandEmpty>
            <CommandGroup>
              {value !== null && value !== '' && (
                <CommandItem value='No language' onSelect={() => choose(null)}>
                  <span className='text-muted-foreground'>No language</span>
                </CommandItem>
              )}
              {options.map((option) => (
                <CommandItem
                  key={option.tag}
                  value={option.tag}
                  keywords={[option.name]}
                  onSelect={() => choose(option.tag)}
                >
                  <Check aria-hidden='true' className={cn('size-4', option.tag === value ? 'opacity-100' : 'opacity-0')} />
                  {option.name}
                  <span className='ml-auto text-xs text-muted-foreground'>{option.tag}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
