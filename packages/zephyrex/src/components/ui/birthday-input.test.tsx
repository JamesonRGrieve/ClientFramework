// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { BirthdayInput, birthdayAge, birthdayText, formatBirthday, parseBirthday } from './birthday-input';

const YEARLESS = '--03-14';
const FULL = '1990-03-14';
const MONTH = 'Month';
const DAY = 'Day';
const YEAR = 'Year (if known)';

describe('parseBirthday and formatBirthday', () => {
  it('reads both stored forms and writes them back unchanged', () => {
    expect(parseBirthday(FULL)).toEqual({ year: 1990, month: 3, day: 14 });
    expect(parseBirthday(YEARLESS)).toEqual({ year: null, month: 3, day: 14 });
    expect(formatBirthday({ year: 1990, month: 3, day: 14 })).toBe(FULL);
    expect(formatBirthday({ year: null, month: 3, day: 14 })).toBe(YEARLESS);
  });

  it('keeps 29 February without a year, and refuses it in a year that has none', () => {
    expect(parseBirthday('--02-29')).not.toBeNull();
    expect(parseBirthday('2001-02-29')).toBeNull();
    expect(parseBirthday('2000-02-29')).not.toBeNull();
  });

  it('refuses anything else', () => {
    for (const value of [null, undefined, '', '1990-3-14', '--04-31', '1990-13-01', 'March 14']) {
      expect(parseBirthday(value)).toBeNull();
    }
  });
});

describe('birthdayText and birthdayAge', () => {
  it('says the day, and the year only when known', () => {
    expect(birthdayText(FULL, 'en-GB')).toBe('14 March 1990');
    expect(birthdayText(YEARLESS, 'en-GB')).toBe('14 March');
    expect(birthdayText('nonsense', 'en-GB')).toBe('');
  });

  it('gives an age only with a year, counting the birthday itself', () => {
    expect(birthdayAge(FULL, new Date(2026, 2, 13))).toBe(35);
    expect(birthdayAge(FULL, new Date(2026, 2, 14))).toBe(36);
    expect(birthdayAge(YEARLESS, new Date(2026, 2, 14))).toBeNull();
  });
});

function Birthday({ initial = '', onChange }: { initial?: string; onChange?: (value: string) => void }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <>
      <span id='born'>Born</span>
      <BirthdayInput
        value={value}
        labelledBy='born'
        locale='en-GB'
        onChange={(next) => {
          setValue(next);
          onChange?.(next);
        }}
      />
    </>
  );
}

describe('BirthdayInput', () => {
  it('stores --MM-DD from a month and day, and YYYY-MM-DD once the year is added', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Birthday onChange={onChange} />);
    expect(screen.getByRole('group', { name: 'Born' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(MONTH), 'March');
    expect(onChange).toHaveBeenLastCalledWith('');
    await user.type(screen.getByLabelText(DAY), '14');
    expect(onChange).toHaveBeenLastCalledWith(YEARLESS);
    await user.type(screen.getByLabelText(YEAR), '1990');
    expect(onChange).toHaveBeenLastCalledWith(FULL);
  });

  it('stores nothing for a day the month does not have, and marks the day', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Birthday onChange={onChange} />);
    await user.selectOptions(screen.getByLabelText(MONTH), 'April');
    await user.type(screen.getByLabelText(DAY), '31');
    expect(onChange).toHaveBeenLastCalledWith('');
    expect(screen.getByLabelText(DAY)).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows a stored birthday in its parts', () => {
    render(<Birthday initial={FULL} />);
    expect(screen.getByLabelText(MONTH)).toHaveValue('3');
    expect(screen.getByLabelText(DAY)).toHaveValue(14);
    expect(screen.getByLabelText(YEAR)).toHaveValue('1990');
  });
});
