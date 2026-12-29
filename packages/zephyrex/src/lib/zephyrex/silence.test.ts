// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isSilent, peakOf, SILENT_PEAK } from './silence';

/** A decoded recording whose channels hold `channels`. */
const decoded = (...channels: number[][]): Pick<AudioBuffer, 'numberOfChannels' | 'getChannelData'> => ({
  numberOfChannels: channels.length,
  getChannelData: (index: number) => Float32Array.from(channels[index] ?? []),
});

/** Web Audio that decodes every recording to `buffer`, or fails when it is an Error. */
const decodesTo = (buffer: ReturnType<typeof decoded> | Error): void => {
  vi.stubGlobal(
    'AudioContext',
    class {
      decodeAudioData = async (): Promise<unknown> =>
        buffer instanceof Error ? Promise.reject(buffer) : Promise.resolve(buffer);
      close = async (): Promise<void> => Promise.resolve();
    },
  );
};

const RECORDING = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' });

describe('peakOf', () => {
  it('reads the loudest sample over every channel, either sign', () => {
    expect(peakOf(decoded([0, 0.2, -0.1], [0.05, -0.6]))).toBeCloseTo(0.6);
    expect(peakOf(decoded())).toBe(0);
  });
});

describe('isSilent', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('finds a recording silent when nothing in it reaches -40 dBFS', async () => {
    decodesTo(decoded([0, SILENT_PEAK / 2, -SILENT_PEAK / 2]));
    expect(await isSilent(RECORDING)).toBe(true);
  });

  it('finds speech not silent', async () => {
    decodesTo(decoded([0, 0.3, -0.25]));
    expect(await isSilent(RECORDING)).toBe(false);
  });

  it('sends what it can’t judge: no Web Audio, or a recording it can’t decode', async () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(await isSilent(RECORDING)).toBe(false);
    decodesTo(new Error('EncodingError'));
    expect(await isSilent(RECORDING)).toBe(false);
  });
});
