// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it('joins class names, leaving out the falsy ones', () => {
    const hidden = false;
    expect(cn('px-2', hidden && 'hidden', undefined, null, '', 'font-medium')).toBe('px-2 font-medium');
  });

  it('takes conditional objects and arrays, as clsx does', () => {
    expect(cn(['grid', ['gap-2']], { 'text-sm': true, 'text-lg': false })).toBe('grid gap-2 text-sm');
  });

  it('lets a later Tailwind class win over an earlier one of the same kind', () => {
    // How a component's own classes give way to the className a caller passes.
    expect(cn('px-2 py-1 text-sm', 'px-4')).toBe('py-1 text-sm px-4');
    expect(cn('bg-background text-foreground', 'bg-muted')).toBe('text-foreground bg-muted');
  });

  it('keeps classes of different kinds, and variants apart from their base', () => {
    expect(cn('p-2', 'px-4')).toBe('p-2 px-4');
    expect(cn('text-sm', 'md:text-lg', 'hover:text-base')).toBe('text-sm md:text-lg hover:text-base');
  });
});
