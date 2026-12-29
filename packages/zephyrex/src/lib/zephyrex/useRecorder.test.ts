// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Recording, useRecorder } from './useRecorder';

const NO_MICROPHONE = 'The microphone could not be used.';
const UNREADABLE = 'The recording could not be read.';

/** A microphone (jsdom has none) recording `audio`, whose one track records whether it was given back. */
function fakeMicrophone(audio = new TextEncoder().encode('ID3')): { stopTrack: ReturnType<typeof vi.fn> } {
  const stopTrack = vi.fn();
  class FakeRecorder extends EventTarget {
    readonly mimeType = 'audio/webm;codecs=opus';
    state: RecordingState = 'inactive';
    start(): void {
      this.state = 'recording';
    }
    stop(): void {
      this.state = 'inactive';
      const available = new Event('dataavailable');
      Object.defineProperty(available, 'data', { value: new Blob([audio], { type: this.mimeType }) });
      this.dispatchEvent(available);
      this.dispatchEvent(new Event('stop'));
    }
  }
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  const getUserMedia = async (): Promise<unknown> => Promise.resolve({ getTracks: () => [{ stop: stopTrack }] });
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  return { stopTrack };
}

describe('useRecorder', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  it('records, then hands over the recording in the browser’s format and gives the microphone back', async () => {
    const { stopTrack } = fakeMicrophone();
    const onRecorded = vi.fn<(recording: Recording) => void>();
    const { result } = renderHook(() => useRecorder(onRecorded));
    expect(result.current.supported).toBe(true);
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.stage).toBe('recording');
    act(() => {
      result.current.stop();
    });
    await vi.waitFor(() => {
      expect(onRecorded).toHaveBeenCalledWith({
        audioBase64: 'SUQz',
        filename: 'voice.webm',
        mimeType: 'audio/webm;codecs=opus',
      });
    });
    expect(result.current.stage).toBe('idle');
    expect(stopTrack).toHaveBeenCalled();
  });

  it('throws a cancelled recording away', async () => {
    const { stopTrack } = fakeMicrophone();
    const onRecorded = vi.fn();
    const { result } = renderHook(() => useRecorder(onRecorded));
    await act(async () => {
      await result.current.start();
    });
    act(() => {
      result.current.cancel();
    });
    expect(stopTrack).toHaveBeenCalled();
    expect(result.current.stage).toBe('idle');
    expect(onRecorded).not.toHaveBeenCalled();
  });

  it('gives the microphone back when the component goes', async () => {
    const { stopTrack } = fakeMicrophone();
    const onRecorded = vi.fn();
    const { result, unmount } = renderHook(() => useRecorder(onRecorded));
    await act(async () => {
      await result.current.start();
    });
    unmount();
    expect(stopTrack).toHaveBeenCalled();
    expect(onRecorded).not.toHaveBeenCalled();
  });

  it('says so when the microphone is refused', async () => {
    fakeMicrophone();
    Object.defineProperty(navigator, 'mediaDevices', {
      value: { getUserMedia: async () => Promise.reject(new Error('NotAllowedError')) },
      configurable: true,
    });
    const { result } = renderHook(() => useRecorder(vi.fn()));
    await act(async () => {
      await result.current.start();
    });
    expect(result.current.problem).toBe(NO_MICROPHONE);
    expect(result.current.stage).toBe('idle');
  });

  it('says so when a recording can’t be made into WAV, and delivers nothing', async () => {
    fakeMicrophone();
    vi.stubGlobal(
      'AudioContext',
      class {
        decodeAudioData = async (): Promise<never> => Promise.reject(new Error('EncodingError'));
        close = async (): Promise<void> => Promise.resolve();
      },
    );
    vi.stubGlobal('OfflineAudioContext', class {});
    const onRecorded = vi.fn();
    const { result } = renderHook(() => useRecorder(onRecorded, { format: 'wav' }));
    await act(async () => {
      await result.current.start();
    });
    act(() => {
      result.current.stop();
    });
    await vi.waitFor(() => {
      expect(result.current.problem).toBe(UNREADABLE);
    });
    expect(onRecorded).not.toHaveBeenCalled();
  });

  it('holds back a recording nothing can be heard on, and says so', async () => {
    fakeMicrophone();
    vi.stubGlobal(
      'AudioContext',
      class {
        decodeAudioData = async (): Promise<unknown> =>
          Promise.resolve({ numberOfChannels: 1, getChannelData: () => new Float32Array(160) });
        close = async (): Promise<void> => Promise.resolve();
      },
    );
    const onRecorded = vi.fn();
    const { result } = renderHook(() => useRecorder(onRecorded));
    await act(async () => {
      await result.current.start();
    });
    act(() => {
      result.current.stop();
    });
    await vi.waitFor(() => {
      expect(result.current.problem).toBe(
        'Nothing could be heard on the recording, so it was not sent. Check the microphone and record again.',
      );
    });
    expect(onRecorded).not.toHaveBeenCalled();
  });

  it('hands over a silent recording when asked not to hold it', async () => {
    fakeMicrophone();
    vi.stubGlobal(
      'AudioContext',
      class {
        decodeAudioData = async (): Promise<unknown> =>
          Promise.resolve({ numberOfChannels: 1, getChannelData: () => new Float32Array(160) });
        close = async (): Promise<void> => Promise.resolve();
      },
    );
    const onRecorded = vi.fn();
    const { result } = renderHook(() => useRecorder(onRecorded, { holdSilence: false }));
    await act(async () => {
      await result.current.start();
    });
    act(() => {
      result.current.stop();
    });
    await vi.waitFor(() => {
      expect(onRecorded).toHaveBeenCalled();
    });
  });

  it('can’t record WAV without Web Audio', () => {
    fakeMicrophone();
    const { result } = renderHook(() => useRecorder(vi.fn(), { format: 'wav' }));
    expect(result.current.supported).toBe(false);
  });
});
