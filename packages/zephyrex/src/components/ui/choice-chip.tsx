// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';

/** The chip's own look: a quiet pill, tinted with the primary colour when chosen or pressed. */
const CHIP =
  'rounded-full border px-3 py-1 text-sm text-muted-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed aria-checked:border-primary aria-checked:bg-primary/10 aria-checked:text-foreground aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring';

type ButtonProps = Omit<ComponentPropsWithoutRef<'button'>, 'type' | 'role' | 'aria-checked' | 'aria-pressed'>;

/** `checked`: one choice of a set. `pressed`: an on/off toggle of its own. One or the other. */
type ChoiceChipProps = ButtonProps & ({ checked: boolean; pressed?: never } | { pressed: boolean; checked?: never });

/**
 * A chip, styled as a pill that fills with the primary tint when on; a `className` adds to that or
 * overrides it. Give the group `ref={chipGroup}` for the arrow keys.
 *
 * With `checked` it is one choice in a set where one at most is chosen: a button that reads as a
 * radio, inside an element with `role='radiogroup'` and the group's name. Unlike a native radio it
 * can be chosen again to clear it ("not recorded"), which is why it is a button.
 *
 * With `pressed` it is a toggle that stands alone ("Only overdue", each of several filters that can
 * all be on): a button with `aria-pressed`, inside a `role='group'` with the group's name.
 */
export function ChoiceChip({ checked, pressed, className, ...button }: ChoiceChipProps): React.JSX.Element {
  const look = cn(CHIP, className);
  if (pressed !== undefined) {
    return <button {...button} type='button' aria-pressed={pressed} className={look} />;
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: a native radio cannot be cleared by choosing it again; this is the WAI-ARIA radio pattern on a button.
    <button {...button} type='button' role='radio' aria-checked={checked} className={look} />
  );
}
