// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AvatarStack, initialsOf, PersonAvatar, PersonChip } from './person-avatar';
import { personTone, personTones } from './person-tone';

const ADA = 'Ada Lovelace';

describe('initialsOf', () => {
  it('takes the first and last word’s initials, at most two', () => {
    expect(initialsOf('Ada King Lovelace')).toBe('AL');
    expect(initialsOf('you')).toBe('Y');
    expect(initialsOf('  ')).toBe('');
  });
});

describe('PersonAvatar', () => {
  it('shows the initials in the person’s own colour, hidden from screen readers', () => {
    const { container } = render(<PersonAvatar id='u-ada' name={ADA} />);
    const badge = container.firstElementChild;
    expect(badge).toHaveTextContent('AL');
    expect(badge).toHaveAttribute('aria-hidden', 'true');
    expect(badge).toHaveClass(`bg-person-${String(personTone('u-ada'))}`, 'text-person-foreground');
  });

  it('takes the view’s colour and given initials when passed', () => {
    const { container } = render(<PersonAvatar id='u-ada' name='You' tone={5} initials='Me' size='md' />);
    const badge = container.firstElementChild;
    expect(badge).toHaveTextContent('Me');
    expect(badge).toHaveClass('bg-person-5', 'size-8');
  });
});

describe('PersonAvatar without an id', () => {
  it('takes its colour from the name', () => {
    const { container } = render(<PersonAvatar name={ADA} />);
    expect(container.firstElementChild).toHaveClass(`bg-person-${String(personTone(ADA))}`);
  });
});

describe('PersonChip', () => {
  it('shows the avatar, the name and the note', () => {
    render(<PersonChip id='u-ada' name={ADA} note='since 2024' />);
    expect(screen.getByText(ADA)).toBeInTheDocument();
    expect(screen.getByText('since 2024')).toBeInTheDocument();
    expect(screen.getByText('AL')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('AvatarStack', () => {
  const PEOPLE = [
    { id: 'u-a', name: ADA },
    { id: 'u-b', name: 'Bo Chen' },
    { name: 'Cy Park' },
    { id: 'u-d', name: 'Di Ruiz' },
    { id: 'u-e', name: 'Ed Moss' },
  ];

  it('is one image named by everyone, showing max avatars and "+n" for the rest', () => {
    render(<AvatarStack people={PEOPLE} max={3} />);
    const stack = screen.getByRole('img');
    expect(stack).toHaveAccessibleName('Ada Lovelace, Bo Chen, Cy Park, Di Ruiz, Ed Moss');
    expect(stack.querySelectorAll('[data-tone]')).toHaveLength(3);
    expect(stack).toHaveTextContent('+2');
  });

  it('gives the people shown their view colours, keyed by id or name', () => {
    render(<AvatarStack people={PEOPLE.slice(0, 3)} />);
    const tones = personTones(['u-a', 'u-b', 'Cy Park']);
    const badges = [...screen.getByRole('img').querySelectorAll('[data-tone]')];
    const shown = badges.map((badge) => badge.getAttribute('data-tone'));
    expect(shown).toEqual(['u-a', 'u-b', 'Cy Park'].map((key) => String(tones.get(key))));
    expect(screen.getByRole('img')).not.toHaveTextContent('+');
  });
});
