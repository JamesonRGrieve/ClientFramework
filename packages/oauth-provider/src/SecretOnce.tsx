// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, useId, useState } from 'react';

/**
 * A client's id and secret, shown the one time the server sends the secret (on registering, and on
 * each rotation): the server keeps only its digest, so it can never be shown again.
 */
export function SecretOnce({
  clientId,
  secret,
  onDone,
}: {
  clientId: string;
  secret: string | null;
  onDone: () => void;
}): ReactElement {
  const ids = { client: useId(), secret: useId() };
  const [copied, setCopied] = useState(false);
  return (
    <div role='region' aria-label='New credentials' className='grid gap-3 rounded-md border border-primary p-4'>
      <div className='grid gap-1'>
        <Label htmlFor={ids.client}>Client ID</Label>
        <Input id={ids.client} readOnly value={clientId} className='font-mono' />
      </div>
      {secret !== null && (
        <div className='grid gap-1'>
          <Label htmlFor={ids.secret}>Client secret</Label>
          <div className='flex gap-2'>
            <Input id={ids.secret} readOnly value={secret} className='font-mono' />
            <Button
              type='button'
              variant='outline'
              onClick={() => {
                void navigator.clipboard.writeText(secret).then(() => setCopied(true));
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <p className='text-sm text-muted-foreground'>
            Copy the secret now and keep it in the app’s configuration: it will not be shown again. Lost, it can only
            be replaced.
          </p>
        </div>
      )}
      <div>
        <Button type='button' onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}
