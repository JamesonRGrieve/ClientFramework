// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { type SizeField, type SizeKey, SizeKeyInput } from './size-key-input';

const RING = 'Ring';
const FIELDS: readonly SizeField[] = [
  { label: RING, units: ['US', 'UK', 'EU'], numeric: true },
  { label: 'Shirt', units: ['XS', 'S', 'M', 'L', 'XL'] },
];
const EMPTY: SizeKey = { label: '', value: '', unit: '' };

let stored: SizeKey = EMPTY;
function Size({ initial = EMPTY }: { initial?: SizeKey }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <SizeKeyInput
      fields={FIELDS}
      value={value}
      onChange={(next) => {
        stored = next;
        setValue(next);
      }}
    />
  );
}

describe('SizeKeyInput', () => {
  it('offers the fields as chips; one sets the label and its first unit, and asks for a number', async () => {
    const user = userEvent.setup();
    render(<Size />);
    await user.click(screen.getByRole('radio', { name: RING }));
    expect(screen.getByLabelText('Size of')).toHaveValue(RING);
    expect(screen.getByLabelText('Unit')).toHaveValue('US');
    expect(screen.getByLabelText('Size')).toHaveAttribute('inputmode', 'decimal');
    await user.type(screen.getByLabelText('Size'), '7.5');
    expect(stored).toEqual({ label: RING, value: '7.5', unit: 'US' });
  });

  it('limits the unit to the known field’s units', async () => {
    const user = userEvent.setup();
    render(<Size />);
    await user.click(screen.getByRole('radio', { name: 'Shirt' }));
    const unit = screen.getByLabelText('Unit');
    expect([...unit.querySelectorAll('option')].map((option) => option.value)).toEqual(['XS', 'S', 'M', 'L', 'XL']);
    expect(screen.getByLabelText('Size')).toHaveAttribute('inputmode', 'text');
  });

  it('takes any other label, with a unit typed freely', async () => {
    const user = userEvent.setup();
    render(<Size />);
    await user.type(screen.getByLabelText('Size of'), 'Hat');
    await user.type(screen.getByLabelText('Unit'), 'cm');
    expect(stored).toEqual({ label: 'Hat', value: '', unit: 'cm' });
    expect(screen.getByRole('radio', { name: RING })).not.toBeChecked();
  });

  it('keeps a stored unit the field no longer lists, as stored', () => {
    render(<Size initial={{ label: RING, value: '52', unit: 'JP' }} />);
    expect(screen.getByLabelText('Unit')).toHaveValue('JP');
  });
});
