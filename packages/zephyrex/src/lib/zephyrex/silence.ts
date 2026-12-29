// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether a recording holds nothing anyone could hear: a muted or missing microphone records
// silence without any error, and the person would otherwise send it unknowing.

/**
 * The loudest sample below which a recording counts as silent: 0.01 of full scale, -40 dBFS.
 * Speech close to a working microphone peaks far above it; a muted input stays at or near 0.
 */
export const SILENT_PEAK = 0.01;

/** The loudest sample in `buffer`, over every channel, from 0 to 1. */
export function peakOf(buffer: Pick<AudioBuffer, 'numberOfChannels' | 'getChannelData'>): number {
  let peak = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    for (const sample of buffer.getChannelData(channel)) {
      peak = Math.max(peak, Math.abs(sample));
    }
  }
  return peak;
}

/**
 * Whether `recorded` is silent. Where the browser can't decode it (no Web Audio, or a format it
 * can't read), it can't be told, so it counts as not silent and is sent as before.
 */
export async function isSilent(recorded: Blob): Promise<boolean> {
  if (typeof AudioContext === 'undefined') {
    return false;
  }
  const decoder = new AudioContext();
  try {
    return peakOf(await decoder.decodeAudioData(await recorded.arrayBuffer())) < SILENT_PEAK;
  } catch {
    return false;
  } finally {
    void decoder.close();
  }
}
