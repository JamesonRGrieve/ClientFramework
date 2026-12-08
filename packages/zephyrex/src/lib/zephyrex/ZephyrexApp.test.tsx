// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as Registry from './ExtensionRegistry';
import { useExtensionsProblem } from './ExtensionRegistry';
import type { ZephyrexConfig } from './types';
import { ZephyrexApp } from './ZephyrexApp';

vi.mock('./ExtensionRegistry', async (importOriginal) => ({
  ...(await importOriginal<typeof Registry>()),
  useExtensionsProblem: vi.fn(() => null),
}));

// Signed out (no session cookie), so nothing asks the API: only the mocked problem shows.
const testConfig: ZephyrexConfig = { server: { baseUrl: 'http://localhost:1996' }, app: { name: 'Test App' } };
const EXTENSIONS_FAILED = 'The list of features this server runs could not be loaded.';

describe('ZephyrexApp when the extension list does not load', () => {
  afterEach(() => {
    vi.mocked(useExtensionsProblem).mockReturnValue(null);
  });

  it('says nothing while the list is read or once it is', () => {
    render(
      <ZephyrexApp config={testConfig}>
        <p>The page.</p>
      </ZephyrexApp>,
    );
    expect(screen.getByText('The page.')).toBeInTheDocument();
    expect(screen.queryByText(EXTENSIONS_FAILED)).not.toBeInTheDocument();
  });

  it('says once that it did not load, with the reason, and reads it again on request', async () => {
    const retry = vi.fn(async () => Promise.resolve(undefined));
    vi.mocked(useExtensionsProblem).mockReturnValue({ error: new Error('Bad gateway'), retry });
    render(
      <ZephyrexApp config={testConfig}>
        <p>The page.</p>
      </ZephyrexApp>,
    );
    expect(screen.getByText('The page.')).toBeInTheDocument();
    expect(screen.getAllByText(EXTENSIONS_FAILED)).toHaveLength(1);
    expect(screen.getByText('Bad gateway')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await Promise.resolve();
    });
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
