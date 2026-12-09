// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AUTH_PATH, MANAGE_PAGE } from 'zephyrex';
import { testConfig } from 'zephyrex/testing';
import {
  cloudFixture,
  NO_SCOPE_DETAIL,
  PACKING_CONTENT,
  PACKING_ID,
  RECAP_CONTENT,
  type StoredFile,
} from './cloud.mocks';
import { CloudFilePicker } from './CloudFilePicker';
import { renderCloud } from './testing.mocks';

const HTTP_BAD_GATEWAY = 502;
const CONNECTED = `${testConfig.auth?.authPath ?? DEFAULT_AUTH_PATH}${MANAGE_PAGE}#manage-connected-accounts`;
const TOP = 'Files in Google Drive';

const listedNames = async (view: ReturnType<typeof renderCloud>, list: string): Promise<string[]> =>
  within(await view.findByRole('list', { name: list }))
    .getAllByRole('button')
    .map((button) => button.textContent ?? '');

describe('CloudFilePicker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists the Drive’s readable files, folders first, and opens a folder and goes back', async () => {
    const view = renderCloud(<CloudFilePicker onPick={vi.fn()} />);
    expect(await listedNames(view, TOP)).toEqual(['Campaign notes folder', 'Packing list.txt', 'Session 12 recap']);
    const user = userEvent.setup();
    await user.click(view.getByRole('button', { name: 'Campaign notes folder' }));
    expect(await listedNames(view, 'Files in Campaign notes')).toEqual(['Session 12 recap']);
    const folders = view.getByRole('navigation', { name: 'Folders' });
    expect(within(folders).getByText('Campaign notes')).toHaveAttribute('aria-current', 'location');
    await user.click(within(folders).getByRole('button', { name: 'Google Drive' }));
    expect(await listedNames(view, TOP)).toHaveLength(3);
  });

  it('searches by name, at most 200 characters, and clears the search', async () => {
    const view = renderCloud(<CloudFilePicker onPick={vi.fn()} />);
    const user = userEvent.setup();
    const search = await view.findByRole('searchbox', { name: 'Search Google Drive' });
    expect(search).toHaveAttribute('maxLength', '200');
    await user.type(search, 'packing');
    await user.click(view.getByRole('button', { name: 'Search' }));
    expect(await view.findByRole('button', { name: 'Clear search' })).toBeInTheDocument();
    expect(await listedNames(view, TOP)).toEqual(['Packing list.txt']);
    await user.click(view.getByRole('button', { name: 'Clear search' }));
    expect(await listedNames(view, TOP)).toHaveLength(3);
    expect(search).toHaveValue('');
  });

  it('says when nothing matches', async () => {
    const view = renderCloud(<CloudFilePicker onPick={vi.fn()} />);
    const user = userEvent.setup();
    await user.type(await view.findByRole('searchbox', { name: 'Search Google Drive' }), 'dragons');
    await user.click(view.getByRole('button', { name: 'Search' }));
    expect(await view.findByText('Nothing here matches “dragons”.')).toBeInTheDocument();
  });

  it('reads the file chosen and gives it, as text, to onPick', async () => {
    const onPick = vi.fn();
    const view = renderCloud(<CloudFilePicker onPick={onPick} />);
    const user = userEvent.setup();
    await user.click(await view.findByRole('button', { name: 'Packing list.txt' }));
    await vi.waitFor(() => {
      expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ path: PACKING_ID, content: PACKING_CONTENT }));
    });
    await user.click(view.getByRole('button', { name: 'Campaign notes folder' }));
    await user.click(await view.findByRole('button', { name: 'Session 12 recap' }));
    await vi.waitFor(() => {
      expect(onPick).toHaveBeenLastCalledWith(expect.objectContaining({ content: RECAP_CONTENT }));
    });
  });

  it('asks a user who never linked Google to connect Drive, with the way to Connected Accounts', async () => {
    const view = renderCloud(<CloudFilePicker onPick={vi.fn()} />, { ...cloudFixture(), link: 'never' });
    const alert = await view.findByRole('alert');
    expect(alert).toHaveTextContent('Connect Google Drive to your account first.');
    expect(within(alert).getByRole('link', { name: 'Connect Google Drive' })).toHaveAttribute('href', CONNECTED);
    expect(view.queryByRole('list', { name: TOP })).not.toBeInTheDocument();
  });

  it('asks a user whose sign-in cannot read Drive to sign in again', async () => {
    const view = renderCloud(<CloudFilePicker onPick={vi.fn()} />, { ...cloudFixture(), link: 'no-scope' });
    const alert = await view.findByRole('alert');
    expect(alert).toHaveTextContent(NO_SCOPE_DETAIL);
    expect(within(alert).getByRole('link', { name: 'Sign in to Google Drive again' })).toHaveAttribute('href', CONNECTED);
  });

  it('says Drive did not answer, with a way to try again', async () => {
    const view = renderCloud(<CloudFilePicker onPick={vi.fn()} />, { ...cloudFixture(), outage: HTTP_BAD_GATEWAY });
    expect(await view.findByText(/Google Drive did not answer/)).toBeInTheDocument();
    expect(view.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('says why a file could not be read, and gives nothing to onPick', async () => {
    const unreadable: StoredFile = {
      path: 'img-scan',
      name: 'Scan',
      mime_type: 'image/png',
      modified_at: null,
      size: null,
      starred: false,
      is_folder: false,
      parents: [],
    };
    const onPick = vi.fn();
    const view = renderCloud(<CloudFilePicker onPick={onPick} />, { ...cloudFixture(), files: [unreadable] });
    await userEvent.setup().click(await view.findByRole('button', { name: 'Scan' }));
    expect(await view.findByText("'Scan' is not a Google Doc or a text file")).toHaveAttribute('role', 'alert');
    expect(onPick).not.toHaveBeenCalled();
  });
});
