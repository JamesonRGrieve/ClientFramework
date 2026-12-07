// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, useId } from 'react';
import { ChoiceChip } from '@/components/ui/choice-chip';
import { Input } from '@/components/ui/input';
import { chipGroup } from '@/hooks/chipKeys';
import { cn } from '@/lib/utils';

/** One kind of size the server knows ({ label, units } from its section's fields). */
export interface SizeField {
  label: string;
  units: readonly string[];
  /** The caller's say that this size is a number (a ring or shoe size): a number keypad on phones. */
  numeric?: boolean | undefined;
}

/** A size as stored: three free strings (the record's label, value and unit). */
export interface SizeKey {
  label: string;
  value: string;
  unit: string;
}

const FIELD =
  'h-9 rounded-md border border-input bg-transparent px-3 text-base shadow-xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm';
const LABEL = 'text-xs text-muted-foreground';

/** The field a label names, matched without regard to case or surrounding space. */
function fieldOf(fields: readonly SizeField[], label: string): SizeField | undefined {
  const wanted = label.trim().toLowerCase();
  return fields.find((field) => field.label.trim().toLowerCase() === wanted);
}

/**
 * One size: what it is for, the size, and its unit. The server's fields are offered as chips for
 * the label (any other label can be typed); a known label limits the unit to that field's units and,
 * when the caller marks it numeric, asks for a number. Values stay free strings, as stored.
 */
export function SizeKeyInput({
  fields,
  value,
  onChange,
  disabled = false,
  className,
}: {
  fields: readonly SizeField[];
  value: SizeKey;
  onChange: (value: SizeKey) => void;
  disabled?: boolean;
  className?: string | undefined;
}): ReactElement {
  const ids = { label: useId(), value: useId(), unit: useId() };
  const field = fieldOf(fields, value.label);
  const units = field?.units ?? [];
  const setLabel = (label: string): void => {
    const next = fieldOf(fields, label);
    // A known label keeps a unit it allows, and otherwise takes its first.
    const unit =
      next === undefined || next.units.length === 0 || next.units.includes(value.unit) ? value.unit : (next.units[0] ?? '');
    onChange({ ...value, label, unit });
  };
  return (
    <div className={cn('grid gap-3', className)}>
      <div className='grid gap-1'>
        <label htmlFor={ids.label} className={LABEL}>
          Size of
        </label>
        <Input id={ids.label} value={value.label} disabled={disabled} onChange={(event) => setLabel(event.target.value)} />
        {fields.length > 0 && (
          <div role='radiogroup' aria-label='Suggested sizes' ref={chipGroup} className='flex flex-wrap gap-1.5'>
            {fields.map((suggestion) => (
              <ChoiceChip
                key={suggestion.label}
                checked={field === suggestion}
                disabled={disabled}
                onClick={() => setLabel(field === suggestion ? '' : suggestion.label)}
              >
                {suggestion.label}
              </ChoiceChip>
            ))}
          </div>
        )}
      </div>
      <div className='flex flex-wrap items-end gap-2'>
        <div className='grid gap-1'>
          <label htmlFor={ids.value} className={LABEL}>
            Size
          </label>
          <Input
            id={ids.value}
            className='w-28'
            value={value.value}
            disabled={disabled}
            inputMode={field?.numeric === true ? 'decimal' : 'text'}
            onChange={(event) => onChange({ ...value, value: event.target.value })}
          />
        </div>
        <div className='grid gap-1'>
          <label htmlFor={ids.unit} className={LABEL}>
            Unit
          </label>
          {units.length > 0 ? (
            <select
              id={ids.unit}
              className={FIELD}
              value={value.unit}
              disabled={disabled}
              onChange={(event) => onChange({ ...value, unit: event.target.value })}
            >
              {units.includes(value.unit) ? null : (
                <option value={value.unit}>{value.unit === '' ? '—' : value.unit}</option>
              )}
              {units.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
          ) : (
            <Input
              id={ids.unit}
              className='w-28'
              value={value.unit}
              disabled={disabled}
              onChange={(event) => onChange({ ...value, unit: event.target.value })}
            />
          )}
        </div>
      </div>
    </div>
  );
}
