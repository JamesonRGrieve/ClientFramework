// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactElement } from 'react';
import { personTone, personToneClass, personTones } from './person-tone';
import { cn } from '@/lib/utils';

const SIZES = {
  xs: 'size-5 text-[0.6rem]',
  sm: 'size-6 text-[0.65rem]',
  md: 'size-8 text-xs',
  lg: 'size-12 text-base',
} as const;

/** Up to two initials from a name: "Ada King Lovelace" → "AL", "You" → "Y". */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words.at(0)?.charAt(0) ?? '';
  const last = words.length > 1 ? (words.at(-1)?.charAt(0) ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

/**
 * A person as a round badge of their initials in their colour (a theme token, see person-tone), the
 * same on every page. Decorative: the name it stands for is shown, or read, beside it. Pass `tone`
 * from personTones for a view of a few people, so no two side by side share a colour.
 */
export function PersonAvatar({
  id,
  name,
  tone,
  initials,
  size = 'sm',
  className,
}: {
  /** The person's account or record id, which picks their colour; their name when there is none. */
  id?: string | undefined;
  name: string;
  /** Their colour in this view (personTones); their own colour otherwise. */
  tone?: number | undefined;
  /** Instead of the name's initials. */
  initials?: string | undefined;
  size?: keyof typeof SIZES;
  className?: string | undefined;
}): ReactElement {
  const own = tone ?? personTone(id ?? name);
  return (
    <span
      aria-hidden='true'
      data-tone={own}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold ring-2 ring-background',
        SIZES[size],
        personToneClass(own),
        className,
      )}
    >
      {initials ?? initialsOf(name)}
    </span>
  );
}

/** A person named in a sentence or a list: their avatar and their name, with an optional note. */
export function PersonChip({
  id,
  name,
  note,
  className,
}: {
  id?: string | undefined;
  name: string;
  /** A few words beside the name, such as a role or a date. */
  note?: string | undefined;
  className?: string | undefined;
}): ReactElement {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2', className)}>
      <PersonAvatar id={id} name={name} size='xs' />
      <span className='truncate'>{name}</span>
      {note !== undefined && <span className='truncate text-xs text-muted-foreground'>{note}</span>}
    </span>
  );
}

/**
 * Several people at a glance: overlapping avatars, no two side by side in one colour, then "+n" for
 * the rest. Read as one image named by everyone in it.
 */
export function AvatarStack({
  people,
  max = 4,
  size = 'sm',
  className,
}: {
  people: readonly { id?: string | undefined; name: string }[];
  /** How many avatars before "+n". */
  max?: number;
  size?: keyof typeof SIZES;
  className?: string | undefined;
}): ReactElement {
  const shown = people.slice(0, max);
  const keyOf = (person: { id?: string | undefined; name: string }): string => person.id ?? person.name;
  const tones = personTones(shown.map(keyOf));
  const rest = people.length - shown.length;
  return (
    <span
      role='img'
      aria-label={people.map((person) => person.name).join(', ')}
      className={cn('inline-flex items-center', className)}
    >
      {shown.map((person, index) => (
        <PersonAvatar
          key={keyOf(person)}
          id={keyOf(person)}
          name={person.name}
          tone={tones.get(keyOf(person))}
          size={size}
          className={index === 0 ? undefined : '-ml-2'}
        />
      ))}
      {rest > 0 && (
        <span
          aria-hidden='true'
          className={cn(
            '-ml-2 inline-flex items-center justify-center rounded-full bg-muted font-semibold text-muted-foreground ring-2 ring-background',
            SIZES[size],
          )}
        >
          +{rest}
        </span>
      )}
    </span>
  );
}
