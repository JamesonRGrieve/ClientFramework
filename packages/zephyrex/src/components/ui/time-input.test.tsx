// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TimeInput, type TimeInputProps, formatTime, parseTime, timeText } from './time-input';

const AFTERNOON = '14:05';
const HOURS = 'Hours';
const MINUTES = 'Minutes';
const PERIOD = 'AM or PM';
const LABEL = 'Starts at';
const VALUETEXT = 'aria-valuetext';

/** A TimeInput holding its own value, so typing moves through the parts as it does on a page. */
function Held({ initial = '', onChange, ...props }: Partial<TimeInputProps> & { initial?: string }): React.JSX.Element {
  const [value, setValue] = useState(initial);
  return (
    <TimeInput
      label={LABEL}
      {...props}
      value={value}
      onChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    />
  );
}

const part = (name: string): HTMLElement => screen.getByRole('spinbutton', { name });

describe('parseTime, formatTime and timeText', () => {
  it('reads the stored 24-hour form and writes it back unchanged', () => {
    expect(parseTime(AFTERNOON)).toEqual({ hour: 14, minute: 5 });
    expect(formatTime({ hour: 14, minute: 5 })).toBe(AFTERNOON);
    expect(formatTime({ hour: 0, minute: 0 })).toBe('00:00');
  });

  it('refuses anything else', () => {
    for (const value of [null, undefined, '', '24:00', '12:60', '9:05', '2:05 pm', '14:05:00']) {
      expect(parseTime(value)).toBeNull();
    }
  });

  it('says the time on the clock asked for, whatever the locale', () => {
    expect(timeText(AFTERNOON)).toBe(AFTERNOON);
    expect(timeText(AFTERNOON, true)).toBe('2:05 pm');
    expect(timeText('00:30', true)).toBe('12:30 am');
    expect(timeText('12:00', true)).toBe('12:00 pm');
    expect(timeText('nonsense', true)).toBe('');
  });
});

describe('TimeInput', () => {
  it('is one named group of spin buttons, each saying the whole time', () => {
    render(<Held initial={AFTERNOON} hour12 />);
    expect(screen.getByRole('group', { name: LABEL })).toBeInTheDocument();
    expect(part(HOURS)).toHaveTextContent('2');
    expect(part(MINUTES)).toHaveTextContent('05');
    expect(part(PERIOD)).toHaveTextContent('pm');
    for (const name of [HOURS, MINUTES, PERIOD]) {
      expect(part(name)).toHaveAttribute(VALUETEXT, '2:05 pm');
    }
  });

  it('shows the 24-hour clock with no am or pm part', () => {
    render(<Held initial={AFTERNOON} />);
    expect(part(HOURS)).toHaveTextContent('14');
    expect(part(HOURS)).toHaveAttribute(VALUETEXT, AFTERNOON);
    expect(screen.queryByRole('spinbutton', { name: PERIOD })).toBeNull();
  });

  it('takes typed digits, moving on as each part fills', async () => {
    const onChange = vi.fn();
    render(<Held onChange={onChange} />);
    await userEvent.click(part(HOURS));
    await userEvent.keyboard('0930');
    expect(onChange).toHaveBeenLastCalledWith('09:30');
    expect(part(MINUTES)).toHaveTextContent('30');
  });

  it('moves straight on after an hour digit no second could follow', async () => {
    const onChange = vi.fn();
    render(<Held onChange={onChange} hour12 />);
    await userEvent.click(part(HOURS));
    await userEvent.keyboard('745p');
    expect(onChange).toHaveBeenLastCalledWith('19:45');
    expect(part(PERIOD)).toHaveFocus();
  });

  it('stores 12 am as midnight and 12 pm as noon', async () => {
    const onChange = vi.fn();
    render(<Held onChange={onChange} hour12 />);
    await userEvent.click(part(HOURS));
    await userEvent.keyboard('1200a');
    expect(onChange).toHaveBeenLastCalledWith('00:00');
    await userEvent.keyboard('p');
    expect(onChange).toHaveBeenLastCalledWith('12:00');
  });

  it('steps with the arrow keys, wrapping, and minutes by the step', async () => {
    const onChange = vi.fn();
    render(<Held initial='23:58' onChange={onChange} minuteStep={5} />);
    await userEvent.click(part(HOURS));
    await userEvent.keyboard('{ArrowUp}');
    expect(onChange).toHaveBeenLastCalledWith('00:58');
    await userEvent.keyboard('{ArrowRight}{ArrowUp}');
    expect(onChange).toHaveBeenLastCalledWith('00:00');
    await userEvent.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith('00:55');
    await userEvent.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith('00:50');
  });

  it('gives an empty value once a part is cleared, and the time again once it is filled', async () => {
    const onChange = vi.fn();
    render(<Held initial={AFTERNOON} onChange={onChange} />);
    await userEvent.click(part(MINUTES));
    await userEvent.keyboard('{Backspace}');
    expect(onChange).toHaveBeenLastCalledWith('');
    expect(part(MINUTES)).toHaveAttribute(VALUETEXT, 'empty');
    await userEvent.keyboard('{End}');
    expect(onChange).toHaveBeenLastCalledWith('14:59');
  });

  it('follows a new value from outside, and a change of clock', () => {
    const { rerender } = render(<TimeInput label={LABEL} value='08:15' onChange={vi.fn()} />);
    expect(part(HOURS)).toHaveTextContent('08');
    rerender(<TimeInput label={LABEL} value='20:15' onChange={vi.fn()} />);
    expect(part(HOURS)).toHaveTextContent('20');
    rerender(<TimeInput label={LABEL} value='20:15' onChange={vi.fn()} hour12 />);
    expect(part(HOURS)).toHaveTextContent('8');
    expect(part(PERIOD)).toHaveTextContent('pm');
  });

  it('takes no keys and no focus when disabled', async () => {
    const onChange = vi.fn();
    render(<Held initial={AFTERNOON} onChange={onChange} disabled />);
    expect(part(HOURS)).toHaveAttribute('tabindex', '-1');
    part(HOURS).focus();
    await userEvent.keyboard('{ArrowUp}1');
    expect(onChange).not.toHaveBeenCalled();
  });
});
