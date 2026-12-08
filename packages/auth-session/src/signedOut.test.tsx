// SPDX-License-Identifier: AGPL-3.0-or-later
// Signed out, the sessions panel asks the API for nothing: its list waits for a session.
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { TestWrapper, withoutSession } from 'zephyrex/testing';
import { Sessions } from './Sessions';

const HTTP_OK = 200;
/** Long enough for any request a render would send to have been sent. */
const SETTLE_MS = 100;

describe('a signed-out page', () => {
  let fetchMock: Mock<typeof fetch>;
  let signIn: () => void;

  beforeEach(() => {
    // The test setup signs every test in; this reads as a signed-out visitor.
    signIn = withoutSession();
    fetchMock = vi.fn<typeof fetch>(async () => Promise.resolve(new Response('{}', { status: HTTP_OK })));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    signIn();
  });

  it('asks nothing through Sessions', async () => {
    render(
      <TestWrapper>
        <Sessions />
      </TestWrapper>,
    );
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, SETTLE_MS);
      });
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
