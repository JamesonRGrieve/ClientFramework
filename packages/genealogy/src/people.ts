// SPDX-License-Identifier: AGPL-3.0-or-later
import { parseBirthday } from 'zephyrex/ui/birthday-input';
import type { Lineage, Person } from './genealogyApi';

const DATE_CHARS = 10;
const YEAR_CHARS = 4;

/** A person's name as shown, or a placeholder for a record without one. */
export const personName = (person: Pick<Person, 'name'> | undefined): string =>
  person?.name === null || person?.name === undefined || person.name.trim() === '' ? 'Unnamed person' : person.name;

/**
 * A stored date as a date field holds it: YYYY-MM-DD, or --MM-DD without a year. birth_date is stored
 * in those forms; death_date is a server datetime whose time is dropped ("1900-03-12T00:00:00" →
 * "1900-03-12"). '' when there is none or it is unreadable.
 */
export function dateInput(value: string | null): string {
  const date = value === null ? '' : value.slice(0, DATE_CHARS);
  return parseBirthday(date) === null ? '' : date;
}

/** A date field's value as the server takes it: the date (a birthday may lack its year), or null when it is empty or unreadable. */
export function dateField(value: string): string | null {
  return parseBirthday(value) === null ? null : value;
}

/** A stored date's year as text, or '' without one. */
function yearOf(value: string | null): string {
  const year = parseBirthday(dateInput(value))?.year ?? null;
  return year === null ? '' : String(year).padStart(YEAR_CHARS, '0');
}

/** "1900–1975", "b. 1900", "d. 1975", or '' when neither year is known. */
export function lifeSpan({ birth_date: birth, death_date: death }: Pick<Person, 'birth_date' | 'death_date'>): string {
  const born = yearOf(birth);
  const died = yearOf(death);
  if (born !== '' && died !== '') {
    return `${born}–${died}`;
  }
  return born !== '' ? `b. ${born}` : died !== '' ? `d. ${died}` : '';
}

/** A walk's relatives grouped by generation, nearest first. */
export function byGeneration(lineage: Lineage): { generation: number; personIds: string[] }[] {
  const groups = new Map<number, string[]>();
  for (const { person_id: personId, generation } of lineage.relatives) {
    groups.set(generation, [...(groups.get(generation) ?? []), personId]);
  }
  return [...groups.entries()].sort(([a], [b]) => a - b).map(([generation, personIds]) => ({ generation, personIds }));
}

/** "Parents", "Grandparents", "Great-grandparents", "2× great-grandparents" (or the children's equivalents). */
export function generationTitle(generation: number, direction: 'ancestors' | 'descendants'): string {
  const [one, many] = direction === 'ancestors' ? ['Parents', 'parents'] : ['Children', 'children'];
  if (generation <= 1) {
    return one;
  }
  const greats = generation - 2;
  const prefix = greats === 0 ? 'Grand' : greats === 1 ? 'Great-grand' : `${greats}× great-grand`;
  return `${prefix}${many}`;
}

/** A person's initials, for their avatar: the first letters of their first and last names. */
export function personInitials(person: Pick<Person, 'name'> | undefined): string {
  const words = personName(person)
    .split(/\s+/u)
    .filter((word) => word !== '');
  const first = words[0]?.charAt(0) ?? '?';
  const last = words.length > 1 ? (words.at(-1)?.charAt(0) ?? '') : '';
  return `${first}${last}`.toUpperCase();
}
