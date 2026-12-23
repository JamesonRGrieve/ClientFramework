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
/** "RIFF" and the size after it, which the size leaves out. */
const RIFF_PREAMBLE_BYTES = 8;
const UINT16_BYTES = 2;
const UINT32_BYTES = 4;

/** One header field: four ASCII characters, or a little-endian 16- or 32-bit number. */
type Field = { tag: string } | { u16: number } | { u32: number };

/** Writes `text` (ASCII) at `offset`. */
function writeAscii(view: DataView, offset: number, text: string): void {
  for (let index = 0; index < text.length; index++) {
    view.setUint8(offset + index, text.charCodeAt(index));
  }
}

/** Writes `fields` one after another from the start of `view`. */
function writeHeader(view: DataView, fields: readonly Field[]): void {
  let offset = 0;
  fields.forEach((field) => {
    if ('tag' in field) {
      writeAscii(view, offset, field.tag);
      offset += field.tag.length;
    } else if ('u16' in field) {
      view.setUint16(offset, field.u16, true);
      offset += UINT16_BYTES;
    } else {
      view.setUint32(offset, field.u32, true);
      offset += UINT32_BYTES;
    }
  });
}

/** `samples` (mono, -1 to 1) as a 16-bit PCM WAV file at `rate` samples a second. */
export function encodeWav(samples: Float32Array, rate: number): Uint8Array<ArrayBuffer> {
  const dataBytes = samples.length * BYTES_PER_SAMPLE;
  const buffer = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);
  writeHeader(view, [
    { tag: 'RIFF' },
    { u32: HEADER_BYTES - RIFF_PREAMBLE_BYTES + dataBytes },
    { tag: 'WAVE' },
    { tag: 'fmt ' },
    { u32: FMT_CHUNK_BYTES },
    { u16: PCM },
    { u16: MONO },
    { u32: rate },
    { u32: rate * MONO * BYTES_PER_SAMPLE },
    { u16: MONO * BYTES_PER_SAMPLE },
    { u16: BITS_PER_SAMPLE },
    { tag: 'data' },
    { u32: dataBytes },
  ]);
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
  const frameCount = Math.ceil(decoded.duration * WAV_SAMPLE_RATE);
  if (frameCount === 0) {
    return encodeWav(new Float32Array(0), WAV_SAMPLE_RATE);
  }
  // One output channel: Web Audio mixes the source down to it as it resamples.
  const resampler = new OfflineAudioContext(MONO, frameCount, WAV_SAMPLE_RATE);
  const source = resampler.createBufferSource();
  source.buffer = decoded;
  source.connect(resampler.destination);
  source.start();
  const rendered = await resampler.startRendering();
  return encodeWav(rendered.getChannelData(0), WAV_SAMPLE_RATE);
}
