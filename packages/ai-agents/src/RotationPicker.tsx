// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, useId } from 'react';
import { useRotations } from './agentsApi';

const DEFAULT = '';

/**
 * Choose the rotation of model instances an agent thinks with, or none (the default). When the
 * rotations fail to load, the rotation chosen is still shown as chosen, by a disabled option, so the
 * form never claims the default models and an unchanged save sends nothing.
 */
export function RotationPicker({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (rotationId: string | null) => void;
}): ReactElement {
  const id = useId();
  const { data: rotations = [], error } = useRotations();
  const unnamed = error !== undefined && value !== null && !rotations.some(({ id: rotation }) => rotation === value);
  return (
    <div className='grid gap-1'>
      <Label htmlFor={id}>Thinks with</Label>
      <select
        id={id}
        className='rounded-md border bg-background px-2 py-2 text-sm'
        value={value ?? DEFAULT}
        onChange={(event) => onChange(event.target.value === DEFAULT ? null : event.target.value)}
      >
        <option value={DEFAULT}>The default models</option>
        {unnamed && (
          <option value={value} disabled>
            Current rotation (names couldn&apos;t be loaded)
          </option>
        )}
        {rotations.map((rotation) => (
          <option key={rotation.id} value={rotation.id}>
            {rotation.name}
          </option>
        ))}
      </select>
    </div>
  );
}
