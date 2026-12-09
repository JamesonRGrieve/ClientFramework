// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeEventSource, TestWrapper, testConfig } from 'zephyrex/testing';
import { LiveWorld } from './LiveWorld';
import { worldStreamPath } from './worldEvents';
import { REVOKED_TEXT } from './WorldView';

const HTTP_OK = 200;
const WORLD = 'solenne';

describe('LiveWorld', () => {
  let fake: ReturnType<typeof fakeEventSource>;

  beforeEach(() => {
    fake = fakeEventSource();
    vi.stubGlobal('EventSource', fake.EventSource);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.resolve(new Response('{}', { status: HTTP_OK }))),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the world live, hands notices on, and ends the view when access is revoked', async () => {
    const onNotice = vi.fn();
    const onResync = vi.fn();
    const view = render(
      <TestWrapper>
        <LiveWorld worldId={WORLD} onNotice={onNotice} onResync={onResync}>
          <p>The harbour at dusk</p>
        </LiveWorld>
      </TestWrapper>,
    );
    expect(await view.findByText('Connecting to the table…')).toBeInTheDocument();
    const stream = fake.latest();
    expect(stream.url).toBe(`${testConfig.server.baseUrl}${worldStreamPath(WORLD)}`);
    act(() => stream.open());
    expect(view.getByText('Live')).toBeInTheDocument();
    expect(onResync).toHaveBeenCalledOnce();
    act(() => stream.frame({ type: 'roll' }, 'vtt'));
    expect(onNotice).toHaveBeenCalledWith(expect.objectContaining({ type: 'roll' }));
    act(() => stream.frame({ world_id: WORLD }, 'revoked'));
    expect(view.getByText(REVOKED_TEXT)).toBeInTheDocument();
    expect(view.queryByText('The harbour at dusk')).not.toBeInTheDocument();
  });
});
