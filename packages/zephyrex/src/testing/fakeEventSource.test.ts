// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest';
import { fakeEventSource } from './fakeEventSource';

describe('fakeEventSource', () => {
  it('records each stream and drives it as a server would', () => {
    const fake = fakeEventSource();
    expect(() => fake.latest()).toThrow('No stream was opened');
    const stream = new fake.EventSource('http://api/v1/feed', { withCredentials: true });
    expect(fake.latest()).toBe(stream);
    expect(stream.withCredentials).toBe(true);
    expect(stream.readyState).toBe(fake.EventSource.CONNECTING);

    const seen = vi.fn();
    stream.addEventListener('open', () => {
      seen('open', stream.readyState);
    });
    stream.addEventListener('vtt', (event) => {
      seen('vtt', event instanceof MessageEvent ? event.data : null);
    });
    stream.addEventListener('error', () => {
      seen('error', stream.readyState);
    });
    stream.open();
    stream.frame({ id: 'd1' }, 'vtt');
    stream.drop();
    stream.refuse();
    expect(seen.mock.calls).toEqual([
      ['open', fake.EventSource.OPEN],
      ['vtt', '{"id":"d1"}'],
      ['error', fake.EventSource.CONNECTING],
      ['error', fake.EventSource.CLOSED],
    ]);
  });

  it('closes, and sends unnamed frames as message events', () => {
    const fake = fakeEventSource();
    const stream = new fake.EventSource('http://api/v1/feed');
    expect(stream.withCredentials).toBe(false);
    const seen = vi.fn();
    stream.addEventListener('message', (event) => {
      seen(event instanceof MessageEvent ? event.data : null);
    });
    stream.raw('plain');
    stream.close();
    expect(seen).toHaveBeenCalledWith('plain');
    expect(stream.readyState).toBe(fake.EventSource.CLOSED);
  });
});
