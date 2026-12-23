// SPDX-License-Identifier: AGPL-3.0-or-later
// A browser recording as WAV: 16 kHz, mono, 16-bit PCM, the one format every transcription server
// we use is known to take. Browsers record in webm, ogg or mp4, so the recording is decoded,
// mixed down and resampled with Web Audio, then written out.

/** The rate speech recognition works at; higher only makes the file bigger. */
export const WAV_SAMPLE_RATE = 16_000;

const HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2;
const PCM = 1;
const MONO = 1;
const BITS_PER_SAMPLE = 16;
const FMT_CHUNK_BYTES = 16;
const INT16_MAX = 0x7fff;
const INT16_MIN = -0x8000;

/** Writes `text` (ASCII) at `offset`. */
function writeAscii(view: DataView, offset: number, text: string): void {
  for (let index = 0; index < text.length; index++) {
    view.setUint8(offset + index, text.charCodeAt(index));
  }
}

/** `samples` (mono, -1 to 1) as a 16-bit PCM WAV file at `sampleRate`. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array<ArrayBuffer> {
  const dataBytes = samples.length * BYTES_PER_SAMPLE;
  const buffer = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);
  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, HEADER_BYTES - 8 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, FMT_CHUNK_BYTES, true);
  view.setUint16(20, PCM, true);
  view.setUint16(22, MONO, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * MONO * BYTES_PER_SAMPLE, true);
  view.setUint16(32, MONO * BYTES_PER_SAMPLE, true);
  view.setUint16(34, BITS_PER_SAMPLE, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);
  samples.forEach((sample, index) => {
    const clamped = Math.max(-1, Math.min(1, sample));
    const value = clamped < 0 ? Math.round(clamped * -INT16_MIN) : Math.round(clamped * INT16_MAX);
    view.setInt16(HEADER_BYTES + index * BYTES_PER_SAMPLE, Math.max(INT16_MIN, Math.min(INT16_MAX, value)), true);
  });
  return new Uint8Array(buffer);
}

/** Whether this browser has the Web Audio pieces {@link toWav} needs (false on the server). */
export const canMakeWav = (): boolean => typeof AudioContext !== 'undefined' && typeof OfflineAudioContext !== 'undefined';

/** A recording in whatever format the browser made it, as 16 kHz mono 16-bit PCM WAV. */
export async function toWav(recorded: Blob): Promise<Uint8Array<ArrayBuffer>> {
  const decoder = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await decoder.decodeAudioData(await recorded.arrayBuffer());
  } finally {
    void decoder.close();
  }
  const frames = Math.ceil(decoded.duration * WAV_SAMPLE_RATE);
  if (frames === 0) {
    return encodeWav(new Float32Array(0), WAV_SAMPLE_RATE);
  }
  // One output channel: Web Audio mixes the source down to it as it resamples.
  const resampler = new OfflineAudioContext(MONO, frames, WAV_SAMPLE_RATE);
  const source = resampler.createBufferSource();
  source.buffer = decoded;
  source.connect(resampler.destination);
  source.start();
  const rendered = await resampler.startRendering();
  return encodeWav(rendered.getChannelData(0), WAV_SAMPLE_RATE);
}
