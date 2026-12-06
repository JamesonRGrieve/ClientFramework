// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CSSProperties, ReactElement } from 'react';
import { cn } from '@/lib/utils';

const TILE =
  'group relative flex cursor-pointer flex-col items-center gap-1 overflow-hidden rounded-lg border px-1 py-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted has-[:checked]:text-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring';
/** The chosen tile without a tone: the primary tint, as a chosen chip. */
const PLAIN = 'has-[:checked]:border-primary has-[:checked]:bg-primary/10';
/**
 * The chosen tile with a tone: its border in the tone and its fill a tint of it, so the words keep
 * their contrast whatever the tone (a full-strength red or amber under foreground text would not).
 */
const TONED = 'has-[:checked]:border-(--tone) has-[:checked]:bg-[color-mix(in_oklab,var(--tone)_30%,transparent)]';

/**
 * A whole number from a short range, each value named (a mood: Awful … Great): one tap, the words
 * visible, the number kept underneath. Native radios, so arrow keys and the label work as usual.
 *
 * `tones` colours the values as the app colours them elsewhere (a mood history red through green):
 * the chosen tile fills with its tone, and every other toned tile shows it as a thin bar along its
 * bottom edge, so the scale reads the same as the history beside it.
 */
export function Scale({
  name,
  labelledBy,
  labels,
  min,
  value,
  onChange,
  tones,
  className,
}: {
  /** The radios' group name; one per form field. */
  name: string;
  /** The id of the field's label, which names the group. */
  labelledBy: string;
  /** One word per whole value from `min` up. */
  labels: readonly string[];
  min: number;
  /** The chosen value as text ('' for none), as a form draft keeps it. */
  value: string;
  onChange: (value: string) => void;
  /** A CSS colour per whole value; values without one stay plain. */
  tones?: Readonly<Record<number, string>> | undefined;
  className?: string | undefined;
}): ReactElement {
  return (
    <div role='radiogroup' aria-labelledby={labelledBy} className={cn('grid auto-cols-fr grid-flow-col gap-1.5', className)}>
      {labels.map((word, index) => {
        const whole = min + index;
        const option = String(whole);
        const tone = tones?.[whole];
        const style: (CSSProperties & { '--tone'?: string }) | undefined =
          tone === undefined ? undefined : { '--tone': tone };
        return (
          <label key={option} className={cn(TILE, tone === undefined ? PLAIN : TONED)} style={style}>
            <input
              type='radio'
              className='sr-only'
              name={name}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            <span className='text-base font-semibold tabular-nums text-foreground'>{option}</span>
            {word}
            {tone !== undefined && (
              <span
                aria-hidden='true'
                data-tone-bar=''
                className='absolute inset-x-0 bottom-0 h-1 bg-(--tone) group-has-[:checked]:hidden'
              />
            )}
          </label>
        );
      })}
    </div>
  );
}
