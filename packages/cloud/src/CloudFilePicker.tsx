// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { Button } from '@jgrieve/forms/components/ui/button';
import { Input } from '@jgrieve/forms/components/ui/input';
import { Label } from '@jgrieve/forms/components/ui/label';
import { type ReactElement, type SyntheticEvent, useId, useState } from 'react';
import { DEFAULT_AUTH_PATH, MANAGE_PAGE, useClient, useZephyrexConfig } from 'zephyrex';
import { ListStatus } from 'zephyrex/ui/list-status';
import { LoadProblem } from 'zephyrex/ui/load-problem';
import { ProblemText } from 'zephyrex/ui/problem-text';
import {
  type CloudFile,
  type CloudFileContent,
  type CloudRefusal,
  cloudRefusal,
  GOOGLE_DRIVE,
  GOOGLE_DRIVE_NAME,
  MAX_SEARCH_LENGTH,
  readCloudFile,
  useCloudFiles,
} from './cloudApi';

/** The account page's Connected Accounts section (oauth_consumer's management tab), where a service is linked. */
const CONNECTED_ACCOUNTS_ANCHOR = 'manage-connected-accounts';

export interface CloudFilePickerProps {
  /** Given the file the user chose, read as text. */
  onPick: (file: CloudFileContent) => void;
  /** The delegated service to browse, by the server's name for it. */
  provider?: string;
  /** The service in plain words. */
  serviceName?: string;
}

type Folder = Pick<CloudFile, 'path' | 'name'>;

/** A refusal the user can mend by linking the service (again) on the account page, with the way there. */
function LinkNeeded({ refusal, serviceName }: { refusal: CloudRefusal; serviceName: string }): ReactElement {
  const { config } = useZephyrexConfig();
  const connected = `${config.auth?.authPath ?? DEFAULT_AUTH_PATH}${MANAGE_PAGE}#${CONNECTED_ACCOUNTS_ANCHOR}`;
  return (
    <p role='alert' className='text-sm'>
      {refusal.text}{' '}
      <a href={connected} className='underline'>
        {refusal.kind === 'connect' ? `Connect ${serviceName}` : `Sign in to ${serviceName} again`}
      </a>
    </p>
  );
}

/**
 * The signed-in user's own documents and text files at a service they signed in to (Google Drive): its
 * folders to open, a search, and a file to choose, which is read as text and given to `onPick`.
 */
export function CloudFilePicker({
  onPick,
  provider = GOOGLE_DRIVE,
  serviceName = GOOGLE_DRIVE_NAME,
}: CloudFilePickerProps): ReactElement {
  const client = useClient();
  const searchId = useId();
  // The folders opened, outermost first; empty at the top.
  const [trail, setTrail] = useState<Folder[]>([]);
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [reading, setReading] = useState<string | null>(null);
  const [readRefusal, setReadRefusal] = useState<CloudRefusal | null>(null);
  const here = trail.at(-1);
  const files = useCloudFiles(provider, here?.path ?? '', search);
  const listRefusal = files.error === undefined ? null : cloudRefusal(files.error, serviceName);
  const listed = files.data ?? [];

  const open = (depth: number, folder?: Folder): void => {
    setTrail([...trail.slice(0, depth), ...(folder === undefined ? [] : [folder])]);
    // A folder opened shows everything in it, so any search ends.
    setDraft('');
    setSearch('');
    setReadRefusal(null);
  };

  const submitSearch = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setSearch(draft.trim());
  };

  const choose = (file: CloudFile): void => {
    setReading(file.path);
    setReadRefusal(null);
    void (async (): Promise<void> => {
      try {
        onPick(await readCloudFile(client, provider, file.path));
      } catch (error) {
        setReadRefusal(cloudRefusal(error, serviceName));
      }
      setReading(null);
    })();
  };

  const place = here === undefined ? serviceName : here.name;

  return (
    <div className='grid gap-3'>
      <search>
        <form className='flex flex-wrap items-end gap-2' onSubmit={submitSearch}>
          <div className='grid gap-1'>
            <Label htmlFor={searchId}>Search {serviceName}</Label>
            <Input
              id={searchId}
              type='search'
              maxLength={MAX_SEARCH_LENGTH}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
          </div>
          <Button type='submit' size='sm'>
            Search
          </Button>
          {search !== '' && (
            <Button
              type='button'
              size='sm'
              variant='outline'
              onClick={() => {
                setDraft('');
                setSearch('');
              }}
            >
              Clear search
            </Button>
          )}
        </form>
      </search>

      <nav aria-label='Folders'>
        <ol className='flex flex-wrap gap-1 text-sm'>
          {[{ path: '', name: serviceName }, ...trail].map((folder, depth) => (
            <li key={folder.path} className='flex items-center gap-1'>
              {depth > 0 && <span aria-hidden='true'>/</span>}
              {depth === trail.length ? (
                <span aria-current='location'>{folder.name}</span>
              ) : (
                <Button type='button' size='sm' variant='link' onClick={() => open(depth)}>
                  {folder.name}
                </Button>
              )}
            </li>
          ))}
        </ol>
      </nav>

      {listRefusal !== null && listRefusal.kind !== 'problem' && (
        <LinkNeeded refusal={listRefusal} serviceName={serviceName} />
      )}
      {listRefusal?.kind === 'problem' && (
        <LoadProblem what={`your ${serviceName} files`} error={files.error} onRetry={files.mutate} />
      )}

      {listRefusal === null && listed.length === 0 && (
        <ListStatus loading={files.isLoading} label={`Loading ${place}`}>
          {search === '' ? 'There are no documents or text files here.' : `Nothing here matches “${search}”.`}
        </ListStatus>
      )}
      {listed.length > 0 && (
        <ul aria-label={`Files in ${place}`} className='grid gap-1'>
          {listed.map((file) => (
            <li key={file.path}>
              <Button
                type='button'
                variant='ghost'
                className='w-full justify-start'
                disabled={reading !== null}
                onClick={() => (file.is_folder ? open(trail.length, file) : choose(file))}
              >
                {file.name}
                {file.is_folder && (
                  <>
                    {' '}
                    <span className='text-muted-foreground'>folder</span>
                  </>
                )}
                {reading === file.path && (
                  <>
                    {' '}
                    <span className='text-muted-foreground'>(reading)</span>
                  </>
                )}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {readRefusal !== null && readRefusal.kind !== 'problem' && (
        <LinkNeeded refusal={readRefusal} serviceName={serviceName} />
      )}
      <ProblemText>{readRefusal?.kind === 'problem' ? readRefusal.text : null}</ProblemText>
    </div>
  );
}
