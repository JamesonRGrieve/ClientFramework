// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PushToTalk } from './PushToTalk';

const HOLD = 'Hold to talk';
/** "ID3" as recorded, and as base64. */
const AUDIO = new TextEncoder().encode('ID3');
const AUDIO_BASE64 = 'SUQz';
const OGG = 'voice.ogg';
const RECORDING = 'Recording…';
const NO_MICROPHONE = 'The microphone could not be used.';

interface Microphone {
  /** Called when the microphone is given back. */
  stopTrack: ReturnType<typeof vi.fn>;
  /** How many recorders were made. */
  recorders: () => number;
  getUserMedia: ReturnType<typeof vi.fn>;
}

/** A microphone (jsdom has none) whose one track records whether it was given back. */
function fakeMicrophone(granting: () => Promise<unknown> = async () => Promise.resolve(undefined)): Microphone {
  const stopTrack = vi.fn();
  let made = 0;
  class FakeRecorder extends EventTarget {
    readonly mimeType = 'audio/ogg;codecs=opus';
    state: RecordingState = 'inactive';
    constructor() {
      super();
      made += 1;
    }
    start(): void {
      this.state = 'recording';
    }
    stop(): void {
      this.state = 'inactive';
      const available = new Event('dataavailable');
      Object.defineProperty(available, 'data', { value: new Blob([AUDIO], { type: this.mimeType }) });
      this.dispatchEvent(available);
      this.dispatchEvent(new Event('stop'));
    }
  }
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  const getUserMedia = vi.fn(async () => {
    await granting();
    return { getTracks: () => [{ stop: stopTrack }] };
  });
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  return { stopTrack, recorders: () => made, getUserMedia };
}

/** Web Audio (jsdom has none): every recording decodes to, and resamples to, `samples`. */
function fakeWebAudio(samples: readonly number[]): void {
  const buffer = {
    duration: samples.length / 16_000,
    numberOfChannels: 1,
    getChannelData: () => Float32Array.from(samples),
  };
  vi.stubGlobal(
    'AudioContext',
    class {
      async decodeAudioData(): Promise<unknown> {
        return Promise.resolve(buffer);
      }
      async close(): Promise<void> {
        return Promise.resolve();
      }
    },
  );
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      readonly destination = {};
      createBufferSource(): object {
        return { buffer: null, connect: vi.fn(), start: vi.fn() };
      }
      async startRendering(): Promise<unknown> {
        return Promise.resolve(buffer);
      }
    },
  );
}

describe('PushToTalk', () => {
  beforeEach(() => {
    // jsdom has no pointer capture; the control asks for it on press.
    HTMLElement.prototype.setPointerCapture = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'mediaDevices');
    Reflect.deleteProperty(HTMLElement.prototype, 'setPointerCapture');
  });

  it('records while held, then hands what was said to the answer box and gives the microphone back', async () => {
    const { stopTrack } = fakeMicrophone();
    const transcribe = vi.fn(async () => Promise.resolve('I led the migration.'));
    const onText = vi.fn();
    const view = render(<PushToTalk format='recorded' transcribe={transcribe} onText={onText} />);
    const button = view.getByRole('button', { name: HOLD });
    fireEvent.pointerDown(button, { button: 0, pointerId: 1 });
    expect(await view.findByText(RECORDING)).toBeInTheDocument();
    expect(view.getByRole('button', { name: 'Release to stop' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.pointerUp(button, { button: 0, pointerId: 1 });
    await vi.waitFor(() => {
      expect(onText).toHaveBeenCalledWith('I led the migration.');
    });
    expect(transcribe).toHaveBeenCalledWith({ audioBase64: AUDIO_BASE64, filename: OGG });
    expect(stopTrack).toHaveBeenCalled();
    expect(await view.findByRole('button', { name: HOLD })).toBeEnabled();
  });

  it('records while Space is held on it, once however long the key repeats, without clicking it', async () => {
    const { getUserMedia } = fakeMicrophone();
    const transcribe = vi.fn(async () => Promise.resolve('Twice a week.'));
    const onText = vi.fn();
    const view = render(<PushToTalk format='recorded' transcribe={transcribe} onText={onText} />);
    const button = view.getByRole('button', { name: HOLD });
    button.focus();
    expect(fireEvent.keyDown(button, { key: ' ' })).toBe(false);
    expect(await view.findByText(RECORDING)).toBeInTheDocument();
    fireEvent.keyDown(button, { key: ' ', repeat: true });
    fireEvent.keyDown(button, { key: ' ', repeat: true });
    expect(fireEvent.keyUp(button, { key: ' ' })).toBe(false);
    await vi.waitFor(() => {
      expect(onText).toHaveBeenCalledWith('Twice a week.');
    });
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('records nothing for a press let go before the microphone was granted, and gives it straight back', async () => {
    let grant: () => void = () => undefined;
    const granted = new Promise<void>((resolve) => {
      grant = resolve;
    });
    const { stopTrack, recorders } = fakeMicrophone(async () => granted);
    const transcribe = vi.fn(async () => Promise.resolve(''));
    const view = render(<PushToTalk format='recorded' transcribe={transcribe} onText={vi.fn()} />);
    const button = view.getByRole('button', { name: HOLD });
    fireEvent.pointerDown(button, { button: 0, pointerId: 1 });
    fireEvent.pointerUp(button, { button: 0, pointerId: 1 });
    await act(async () => {
      grant();
      await granted;
    });
    await vi.waitFor(() => {
      expect(stopTrack).toHaveBeenCalled();
    });
    expect(recorders()).toBe(0);
    expect(transcribe).not.toHaveBeenCalled();
    expect(view.getByRole('button', { name: HOLD })).toBeEnabled();
  });

  it('ignores any button but the main one', () => {
    const { getUserMedia } = fakeMicrophone();
    const view = render(<PushToTalk format='recorded' transcribe={vi.fn()} onText={vi.fn()} />);
    fireEvent.pointerDown(view.getByRole('button', { name: HOLD }), { button: 2, pointerId: 1 });
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('says so when the microphone can’t be used', async () => {
    fakeMicrophone(async () => Promise.reject(new Error('denied')));
    const view = render(<PushToTalk format='recorded' transcribe={vi.fn()} onText={vi.fn()} />);
    fireEvent.pointerDown(view.getByRole('button', { name: HOLD }), { button: 0, pointerId: 1 });
    expect(await view.findByRole('alert')).toHaveTextContent(NO_MICROPHONE);
  });

  it('shows why transcription failed, and leaves the answer box alone', async () => {
    fakeMicrophone();
    const onText = vi.fn();
    const transcribe = vi.fn(async () => Promise.reject(new Error('No speech was heard.')));
    const view = render(<PushToTalk format='recorded' transcribe={transcribe} onText={onText} />);
    const button = view.getByRole('button', { name: HOLD });
    fireEvent.pointerDown(button, { button: 0, pointerId: 1 });
    await view.findByText(RECORDING);
    fireEvent.pointerUp(button, { button: 0, pointerId: 1 });
    expect(await view.findByRole('alert')).toHaveTextContent('No speech was heard.');
    expect(onText).not.toHaveBeenCalled();
  });

  it('gives the microphone back and transcribes nothing when it goes mid-recording', async () => {
    const { stopTrack } = fakeMicrophone();
    const transcribe = vi.fn(async () => Promise.resolve(''));
    const view = render(<PushToTalk format='recorded' transcribe={transcribe} onText={vi.fn()} />);
    fireEvent.pointerDown(view.getByRole('button', { name: HOLD }), { button: 0, pointerId: 1 });
    await view.findByText(RECORDING);
    view.unmount();
    expect(stopTrack).toHaveBeenCalled();
    expect(transcribe).not.toHaveBeenCalled();
  });

  it('shows nothing where the browser can’t record', () => {
    vi.stubGlobal('MediaRecorder', undefined);
    const view = render(<PushToTalk format='recorded' transcribe={vi.fn()} onText={vi.fn()} />);
    expect(view.container).toBeEmptyDOMElement();
  });

  it('sends WAV by default, as voice.wav', async () => {
    fakeMicrophone();
    fakeWebAudio([0, 1, -1]);
    // What transcribe was sent, kept as it arrives.
    let sent = { audioBase64: '', filename: '' };
    const transcribe = async (recording: { audioBase64: string; filename: string }): Promise<string> => {
      sent = recording;
      return Promise.resolve('Yes.');
    };
    const onText = vi.fn();
    const view = render(<PushToTalk transcribe={transcribe} onText={onText} />);
    const button = view.getByRole('button', { name: HOLD });
    fireEvent.pointerDown(button, { button: 0, pointerId: 1 });
    await view.findByText(RECORDING);
    fireEvent.pointerUp(button, { button: 0, pointerId: 1 });
    await vi.waitFor(() => {
      expect(onText).toHaveBeenCalledWith('Yes.');
    });
    expect(sent.filename).toBe('voice.wav');
    const wav = Uint8Array.from(atob(sent.audioBase64), (char) => char.charCodeAt(0));
    expect(new TextDecoder().decode(wav.subarray(0, 4))).toBe('RIFF');
    // The header, then three 16-bit samples.
    expect(wav).toHaveLength(44 + 6);
  });

  it('shows nothing for WAV where the browser has no Web Audio', () => {
    fakeMicrophone();
    const view = render(<PushToTalk transcribe={vi.fn()} onText={vi.fn()} />);
    expect(view.container).toBeEmptyDOMElement();
  });
});
