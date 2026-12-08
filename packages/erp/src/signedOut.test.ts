// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
// Signed out, erp's reads ask the API for nothing: each waits for a session.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import { TestWrapper, withoutSession } from 'zephyrex/testing';
import { INVOICE, INVOICE_TYPE } from './erp.mocks';
import { useDocTypes, useDocument, useDocuments } from './erpApi';

const HTTP_OK = 200;
/** Long enough for any request a hook would send to have been sent. */
const SETTLE_MS = 100;
/** Every read the package makes, as its pages call it. */
const READS: [string, () => object][] = [
  ['useDocTypes', (): object => useDocTypes()],
  ['useDocuments', (): object => useDocuments(INVOICE_TYPE, 0)],
  ['useDocument', (): object => useDocument(INVOICE_TYPE, INVOICE)],
];

describe('a signed-out page', () => {
  let fetchMock: Mock<typeof fetch>;
  let signIn: () => void;

  beforeEach(() => {
    // The test setup signs every test in; these read as a signed-out visitor.
    signIn = withoutSession();
    fetchMock = vi.fn<typeof fetch>(async () => Promise.resolve(new Response('{}', { status: HTTP_OK })));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    signIn();
  });

  it.each(READS)('asks nothing through %s', async (_name, read) => {
    renderHook(read, { wrapper: TestWrapper });
    await act(async () => {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, SETTLE_MS);
      });
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
