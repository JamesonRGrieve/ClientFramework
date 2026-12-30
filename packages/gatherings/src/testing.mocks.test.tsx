// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useMyGatherings } from './gatheringsApi';
import { renderGatherings } from './testing.mocks';

function GatheringCount(): string {
  return `${String(useMyGatherings().data?.length ?? -1)} to come`;
}

describe('renderGatherings', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders signed in, answering the gatherings routes', async () => {
    const view = renderGatherings(<GatheringCount />);
    expect(await view.findByText('2 to come')).toBeInTheDocument();
  });
});
