// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZoneTime, timeIn } from './zone-time';

const NOON_UTC = new Date(Date.UTC(2026, 11, 5, 12, 0, 30));

describe('timeIn', () => {
  it('gives the time in the zone, and null for a zone it does not know', () => {
    expect(timeIn('Asia/Tokyo', NOON_UTC, 'en-GB')).toBe('21:00');
    expect(timeIn('Not/AZone', NOON_UTC, 'en-GB')).toBeNull();
  });
});

describe('ZoneTime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOON_UTC);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the time there, and moves on at the next minute', async () => {
    render(<ZoneTime zone='Asia/Tokyo' locale='en-GB' />);
    expect(screen.getByText('21:00')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(screen.getByText('21:01')).toBeInTheDocument();
  });

  it('shows nothing without a zone, or for one it does not know', () => {
    const { container, rerender } = render(<ZoneTime zone={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ZoneTime zone='Not/AZone' />);
    expect(container).toBeEmptyDOMElement();
  });
});
