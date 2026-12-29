// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { canRecord, toBase64, voiceFilename } from './recording';
import { isSilent } from './silence';
import { canMakeWav, toWav } from './wav';

/** A finished recording, as a server that transcribes takes it. */
export interface Recording {
  /** The audio, base64. */
  audioBase64: string;
  /** `voice.<ext>`, the extension naming the format (webm, ogg, m4a, mp3, wav or flac). */
  filename: string;
  /** The type the browser recorded in, such as `audio/webm;codecs=opus`. */
  mimeType: string;
}

/**
 * What a finished recording is delivered as: `recorded`, the browser's own format (webm, ogg or
 * mp4); or `wav`, 16 kHz mono 16-bit PCM, which any transcription server takes (`voice.wav`).
 */
export type RecordingFormat = 'recorded' | 'wav';

export interface RecorderOptions {
  /** Default `recorded`. */
  format?: RecordingFormat;
  /**
   * Whether a recording nothing can be heard on is held back with a problem instead of handed
   * over. Default true (AGInteractive#46).
   */
  holdSilence?: boolean;
}

/** `starting` while the browser asks for the microphone; `recording` while it records. */
export type RecorderStage = 'idle' | 'starting' | 'recording';

export interface Recorder {
  /** Whether this browser can record at all (false on the server and on an insecure page). */
  supported: boolean;
  stage: RecorderStage;
  /** Why the last recording failed (the microphone refused or missing, or the audio unreadable), or null. */
  problem: string | null;
  /** Asks for the microphone and starts recording. Does nothing while already started. */
  start: () => Promise<void>;
  /** Stops and hands the recording to `onRecorded`. Stopped before recording began, it records nothing. */
  stop: () => void;
  /** Stops and throws the recording away. */
  cancel: () => void;
}

const NO_MICROPHONE = 'The microphone could not be used.';
const UNREADABLE = 'The recording could not be read.';
const SILENT = 'Nothing could be heard on the recording, so it was not sent. Check the microphone and record again.';

/** Recording support never changes while the page is open, so nothing is subscribed to. */
const subscribeToNothing = (): (() => void) => () => undefined;
const notOnServer = (): boolean => false;
const WAV_TYPE = 'audio/wav';
const canRecordWav = (): boolean => canRecord() && canMakeWav();

/** Stops every track of `stream`, giving the microphone back. */
const release = (stream: MediaStream | null): void => {
  stream?.getTracks().forEach((track) => {
    track.stop();
  });
};

/**
 * Records from the person's microphone, inside the page only: the microphone is asked for on
 * `start` and given back on `stop`, on `cancel` and when the component goes, so nothing records in
 * the background. A finished recording goes to `onRecorded`.
 */
export function useRecorder(
  onRecorded: (recording: Recording) => void | Promise<void>,
  { format = 'recorded', holdSilence = true }: RecorderOptions = {},
): Recorder {
  const wav = format === 'wav';
  const supported = useSyncExternalStore(subscribeToNothing, wav ? canRecordWav : canRecord, notOnServer);
  const [stage, setStage] = useState<RecorderStage>('idle');
  const [problem, setProblem] = useState<string | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  // Whether the recording is still wanted: a stop while the browser is still asking for the
  // microphone turns it off, and the microphone is given back as soon as it arrives.
  const wanted = useRef(false);
  // Whether a stopped recording goes to onRecorded (stop) or is thrown away (cancel, unmount).
  const keep = useRef(false);
  const mounted = useRef(true);
  const deliver = useRef(onRecorded);
  useEffect(() => {
    deliver.current = onRecorded;
  }, [onRecorded]);

  const finish = useCallback((keepIt: boolean): void => {
    wanted.current = false;
    keep.current = keepIt;
    const active = recorder.current;
    if (active !== null && active.state !== 'inactive') {
      active.stop();
    } else {
      release(stream.current);
      stream.current = null;
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    return (): void => {
      mounted.current = false;
      finish(false);
    };
  }, [finish]);

  // The microphone was refused or is missing.
  const refuse = useCallback((): void => {
    wanted.current = false;
    if (mounted.current) {
      setProblem(NO_MICROPHONE);
      setStage('idle');
    }
  }, []);

  // The microphone arrived: record from it, unless the press already ended.
  const begin = useCallback(
    (granted: MediaStream): void => {
      if (!wanted.current || !mounted.current) {
        // Let go before the microphone arrived: nothing to record.
        release(granted);
        if (mounted.current) {
          setStage('idle');
        }
        return;
      }
      stream.current = granted;
      const chunks: Blob[] = [];
      const started = new MediaRecorder(granted);
      started.addEventListener('dataavailable', ({ data }) => {
        chunks.push(data);
      });
      started.addEventListener('stop', () => {
        release(stream.current);
        stream.current = null;
        recorder.current = null;
        if (mounted.current) {
          setStage('idle');
        }
        if (!keep.current) {
          return;
        }
        const audio = new Blob(chunks, { type: started.mimeType });
        void (async (): Promise<void> => {
          if (holdSilence && (await isSilent(audio))) {
            if (mounted.current) {
              setProblem(SILENT);
            }
            return;
          }
          let recording: Recording;
          try {
            recording = wav
              ? { audioBase64: toBase64(await toWav(audio)), filename: voiceFilename(WAV_TYPE), mimeType: WAV_TYPE }
              : {
                  audioBase64: toBase64(new Uint8Array(await audio.arrayBuffer())),
                  filename: voiceFilename(audio.type),
                  mimeType: audio.type,
                };
          } catch {
            if (mounted.current) {
              setProblem(UNREADABLE);
            }
            return;
          }
          await deliver.current(recording);
        })();
      });
      recorder.current = started;
      started.start();
      setStage('recording');
    },
    [wav, holdSilence],
  );

  const start = useCallback(async (): Promise<void> => {
    if (wanted.current || recorder.current !== null) {
      return;
    }
    wanted.current = true;
    setProblem(null);
    setStage('starting');
    let granted: MediaStream;
    try {
      granted = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      refuse();
      return;
    }
    begin(granted);
  }, [begin, refuse]);

  const stop = useCallback((): void => {
    finish(true);
  }, [finish]);
  const cancel = useCallback((): void => {
    finish(false);
  }, [finish]);

  return { supported, stage, problem, start, stop, cancel };
}
