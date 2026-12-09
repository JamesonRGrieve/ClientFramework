// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { type ReactElement, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from 'zephyrex/ui/card';
import { type CloudFileContent, GOOGLE_DRIVE_NAME } from './cloudApi';
import { CloudFilePicker } from './CloudFilePicker';

/** The account page's cloud files: the user's Google Drive to browse, and the file they open, as text. */
export function CloudFiles(): ReactElement {
  const [opened, setOpened] = useState<CloudFileContent | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{GOOGLE_DRIVE_NAME}</CardTitle>
        <CardDescription>
          Your own documents and text files, read with your sign-in. Nothing is kept on this server.
        </CardDescription>
      </CardHeader>
      <CardContent className='grid gap-4'>
        <CloudFilePicker onPick={setOpened} />
        {opened !== null && (
          <section aria-label={opened.name} className='grid gap-2 rounded-md border p-4'>
            <h3 className='font-medium'>{opened.name}</h3>
            <pre className='max-h-96 overflow-auto whitespace-pre-wrap text-sm'>{opened.content}</pre>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
