// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canMakeWav, encodeWav, toWav, WAV_SAMPLE_RATE } from './wav';

const view = (bytes: Uint8Array<ArrayBuffer>): DataView => new DataView(bytes.buffer);
const ascii = (bytes: Uint8Array, from: number, to: number): string => new TextDecoder().decode(bytes.subarray(from, to));

describe('wav', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('writes a 16 kHz mono 16-bit PCM header', () => {
    const wav = encodeWav(new Float32Array(4), WAV_SAMPLE_RATE);
    const header = view(wav);
    expect(ascii(wav, 0, 4)).toBe('RIFF');
    expect(header.getUint32(4, true)).toBe(36 + 8);
    expect(ascii(wav, 8, 16)).toBe('WAVEfmt ');
    expect(header.getUint16(20, true)).toBe(1);
    expect(header.getUint16(22, true)).toBe(1);
    expect(header.getUint32(24, true)).toBe(16_000);
    expect(header.getUint32(28, true)).toBe(32_000);
    expect(header.getUint16(32, true)).toBe(2);
    expect(header.getUint16(34, true)).toBe(16);
    expect(ascii(wav, 36, 40)).toBe('data');
    expect(header.getUint32(40, true)).toBe(8);
    expect(wav).toHaveLength(44 + 8);
  });

  it('scales samples to 16 bits and clips anything past full scale', () => {
    const wav = view(encodeWav(Float32Array.from([0, 1, -1, 0.5, 2, -2]), WAV_SAMPLE_RATE));
    const sample = (index: number): number => wav.getInt16(44 + index * 2, true);
    expect([0, 1, 2, 3, 4, 5].map(sample)).toEqual([0, 32_767, -32_768, 16_384, 32_767, -32_768]);
  });

  it('needs Web Audio to make WAV', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(canMakeWav()).toBe(false);
    vi.stubGlobal('AudioContext', class {});
    vi.stubGlobal('OfflineAudioContext', class {});
    expect(canMakeWav()).toBe(true);
  });

  it('decodes a recording, resamples it to one 16 kHz channel and closes what it opened', async () => {
    const close = vi.fn(async () => Promise.resolve());
    const decoded = { duration: 0.5 };
    vi.stubGlobal(
      'AudioContext',
      class {
        decodeAudioData = vi.fn(async () => Promise.resolve(decoded));
        close = close;
      },
    );
    const made: unknown[][] = [];
    const source: { buffer: object | null; connect: () => void; start: () => void } = {
      buffer: null,
      connect: vi.fn(),
      start: vi.fn(),
    };
    vi.stubGlobal(
      'OfflineAudioContext',
      class {
        readonly destination = {};
        constructor(...args: unknown[]) {
          made.push(args);
        }
        createBufferSource(): typeof source {
          return source;
        }
        async startRendering(): Promise<unknown> {
          return Promise.resolve({ getChannelData: () => new Float32Array(8000) });
        }
      },
    );
    const wav = await toWav(new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }));
    expect(made).toEqual([[1, 8000, 16_000]]);
    expect(source.buffer).toBe(decoded);
    expect(source.start).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
    expect(wav).toHaveLength(44 + 16_000);
  });

  it('closes the decoder even when the recording can’t be decoded', async () => {
    const close = vi.fn(async () => Promise.resolve());
    vi.stubGlobal(
      'AudioContext',
      class {
        decodeAudioData = vi.fn(async () => Promise.reject(new Error('EncodingError')));
        close = close;
      },
    );
    await expect(toWav(new Blob([]))).rejects.toThrow('EncodingError');
    expect(close).toHaveBeenCalled();
  });
});
