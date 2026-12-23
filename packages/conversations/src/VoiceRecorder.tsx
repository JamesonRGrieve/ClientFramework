// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { ProblemText } from 'zephyrex/ui/problem-text';
import { Button } from '@jgrieve/forms/components/ui/button';
import { type ReactElement, useState } from 'react';
import { useClient, useRecorder, writeProblem } from 'zephyrex';
import { sendVoiceMessage } from './conversationsApi';

const SEND_FAILURE = 'The voice message could not be sent.';

/**
 * Record a voice message and send it as a message (a reply to `parentId` when given): the server
 * transcribes it and posts the text. Shown only where the browser can record.
 */
export function VoiceRecorder({
  conversationId,
  parentId,
  onSent,
}: {
  conversationId: string;
  parentId: string | null;
  onSent: () => Promise<void>;
}): ReactElement | null {
  const client = useClient();
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const recorder = useRecorder(async ({ audioBase64, filename }) => {
    setSending(true);
    const sent = (async (): Promise<void> => {
      await sendVoiceMessage(client, conversationId, { audioBase64, filename }, parentId);
      await onSent();
    })();
    setFailure(await writeProblem(sent, SEND_FAILURE));
    setSending(false);
  });

  if (!recorder.supported) {
    return null;
  }
  const recording = recorder.stage !== 'idle';
  return (
    <div className='grid gap-1'>
      {recording ? (
        <Button type='button' variant='outline' onClick={recorder.stop}>
          Stop and send
        </Button>
      ) : (
        <Button
          type='button'
          variant='outline'
          disabled={sending}
          onClick={() => {
            setFailure(null);
            void recorder.start();
          }}
        >
          {sending ? 'Sending…' : 'Record a voice message'}
        </Button>
      )}
      {recorder.stage === 'recording' && (
        <p role='status' className='text-xs text-muted-foreground'>
          Recording…
        </p>
      )}
      <ProblemText>{recorder.problem ?? failure}</ProblemText>
    </div>
  );
}
