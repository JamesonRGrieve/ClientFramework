// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cloudFixture } from './cloud.mocks';
import { GOOGLE_DRIVE, useCloudFiles } from './cloudApi';
import { renderCloud } from './testing.mocks';

function Count(): string {
  return `${String(useCloudFiles(GOOGLE_DRIVE, '', '').data?.length ?? 0)} files`;
}

describe('renderCloud', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders under the Zephyrex test app, answering the cloud routes from the given store', async () => {
    const view = renderCloud(<Count />);
    expect(await view.findByText('3 files')).toBeInTheDocument();
  });

  it('serves none from an empty Drive', async () => {
    const view = renderCloud(<Count />, { ...cloudFixture(), files: [] });
    expect(await view.findByText('0 files')).toBeInTheDocument();
  });
});
