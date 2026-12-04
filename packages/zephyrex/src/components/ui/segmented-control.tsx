// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactNode, useId } from 'react';
import { cn } from '@/lib/utils';

/** How an option reads when chosen: the app's accent, or a meaning of its own. */
export type SegmentTone = 'accent' | 'positive' | 'caution' | 'negative' | 'neutral';

export interface Segment<T extends string> {
  value: T;
  label: string;
  tone?: SegmentTone;
  icon?: ReactNode;
}

// The theme's own status colours, so a chosen segment reads the same as a badge or alert of that kind.
const CHOSEN: Record<SegmentTone, string> = {
  accent: 'has-[:checked]:bg-primary has-[:checked]:text-primary-foreground',
  positive: 'has-[:checked]:bg-success has-[:checked]:text-success-foreground',
  caution: 'has-[:checked]:bg-warning has-[:checked]:text-warning-foreground',
  negative: 'has-[:checked]:bg-destructive has-[:checked]:text-destructive-foreground',
  neutral: 'has-[:checked]:bg-foreground has-[:checked]:text-background',
};

/**
 * A short fixed choice shown all at once, one tap to change: a radio group drawn as joined segments.
 * The radios stay real inputs, so arrow keys, labels and forms work as for any radio group; the
 * circle is hidden and the whole segment is the target. Small segments grow on a touch screen.
 */
export function SegmentedControl<T extends string>({
  label,
  labelledBy,
  options,
  value,
  onChange,
  disabled = false,
  size = 'md',
  name,
  className,
}: {
  /** The group's accessible name, when no visible label names it (`labelledBy`). */
  label?: string;
  labelledBy?: string;
  options: readonly Segment<T>[];
  value: T | null | undefined;
  onChange: (value: T) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  name?: string;
  className?: string;
}): ReactNode {
  const generated = useId();
  const group = name ?? generated;
  const pad =
    size === 'sm'
      ? 'px-2.5 py-1 text-xs pointer-coarse:px-3 pointer-coarse:py-2.5 pointer-coarse:text-sm'
      : 'px-3 py-1.5 text-sm pointer-coarse:py-2.5';
  return (
    <div
      role='radiogroup'
      aria-label={labelledBy === undefined ? label : undefined}
      aria-labelledby={labelledBy}
      aria-disabled={disabled || undefined}
      className={cn('inline-flex max-w-full flex-wrap rounded-lg border bg-muted/40 p-0.5', className)}
    >
      {options.map((option) => (
        <label
          key={option.value}
          className={cn(
            'relative flex cursor-pointer items-center gap-1.5 rounded-md font-medium text-muted-foreground transition-colors select-none',
            'hover:text-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
            'has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60',
            pad,
            CHOSEN[option.tone ?? 'accent'],
          )}
        >
          <input
            type='radio'
            className='sr-only'
            name={group}
            value={option.value}
            checked={value === option.value}
            disabled={disabled}
            onChange={() => {
              onChange(option.value);
            }}
          />
          {option.icon}
          {option.label}
        </label>
      ))}
    </div>
  );
}
