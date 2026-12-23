// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useState,
} from 'react';
import { Button } from '../../../components/ui/button';
import { ProblemText } from '../../../components/ui/problem-text';
import { writeProblem } from '../useGuardedSave';
import { type Recording, type RecordingFormat, useRecorder } from '../useRecorder';
import { cn } from '@/lib/utils';

export interface PushToTalkProps {
  /** Turns a recording into text: the app's own transcription call. */
  transcribe: (recording: Pick<Recording, 'audioBase64' | 'filename'>) => Promise<string>;
  /** Receives the text, for the person to read and edit before they send it. */
  onText: (text: string) => void;
  /**
   * What the recording is sent as: `wav` (the default), 16 kHz mono 16-bit PCM as `voice.wav`,
   * which any transcription server takes; or `recorded`, the browser's own format.
   */
  format?: RecordingFormat;
  /** The button's words while idle (default "Hold to talk"). */
  label?: string;
  disabled?: boolean;
  className?: string;
}

const TRANSCRIBE_FAILURE = 'What you said could not be turned into text.';
const HOLD_KEYS = new Set([' ', 'Enter']);

/** The button's words: what pressing it does now. */
function buttonText(transcribing: boolean, held: boolean, label: string): string {
  if (transcribing) {
    return 'Transcribing…';
  }
  return held ? 'Release to stop' : label;
}

/** What the control is doing, for a screen reader as much as the eye. */
function statusText(recording: boolean, transcribing: boolean): string {
  if (recording) {
    return 'Recording…';
  }
  return transcribing ? 'Turning it into text…' : '';
}

/**
 * Dictation by holding a button: pressing it (pointer, or Space or Enter while it has focus) records
 * from the person's microphone, and letting go turns the recording into text through `transcribe`
 * and hands it to `onText`. The microphone is used only while held and is given back on release and
 * when the control goes. Shown only where the browser can record.
 */
export function PushToTalk({
  transcribe,
  onText,
  format = 'wav',
  label = 'Hold to talk',
  disabled = false,
  className,
}: PushToTalkProps): ReactNode {
  const [transcribing, setTranscribing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const onRecorded = async ({ audioBase64, filename }: Recording): Promise<void> => {
    setTranscribing(true);
    const written = (async (): Promise<void> => {
      onText(await transcribe({ audioBase64, filename }));
    })();
    setFailure(await writeProblem(written, TRANSCRIBE_FAILURE));
    setTranscribing(false);
  };
  const recorder = useRecorder(onRecorded, { format });

  if (!recorder.supported) {
    return null;
  }
  const held = recorder.stage !== 'idle';
  const press = (): void => {
    setFailure(null);
    void recorder.start();
  };
  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    if (event.button !== 0) {
      return;
    }
    // Held, the button keeps the pointer: sliding off it still ends the recording on release.
    event.currentTarget.setPointerCapture(event.pointerId);
    press();
  };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (!HOLD_KEYS.has(event.key)) {
      return;
    }
    // The keys hold the button down; they must not also click it.
    event.preventDefault();
    if (!event.repeat) {
      press();
    }
  };
  const onKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (HOLD_KEYS.has(event.key)) {
      event.preventDefault();
      recorder.stop();
    }
  };

  return (
    <div className={cn('grid gap-1', className)}>
      <Button
        type='button'
        variant={held ? 'default' : 'outline'}
        aria-pressed={held}
        disabled={disabled || transcribing}
        className='touch-none select-none'
        onPointerDown={onPointerDown}
        onPointerUp={recorder.stop}
        onPointerCancel={recorder.stop}
        onLostPointerCapture={recorder.stop}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={recorder.stop}
        onContextMenu={(event) => {
          // A long press on a phone would open the context menu instead of recording.
          event.preventDefault();
        }}
      >
        {buttonText(transcribing, held, label)}
      </Button>
      <p role='status' className='text-xs text-muted-foreground'>
        {statusText(recorder.stage === 'recording', transcribing)}
      </p>
      <ProblemText>{recorder.problem ?? failure}</ProblemText>
    </div>
  );
}
