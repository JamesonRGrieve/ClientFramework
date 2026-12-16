// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { authEmailVerificationExtension } from './index';

describe('authEmailVerificationExtension', () => {
  it("pairs with the server's auth_email_verification extension, and places what it declares", () => {
    expect(entryShape(authEmailVerificationExtension)).toEqual({
      name: 'auth_email_verification',
      serverExtension: 'auth_email_verification',
      displayName: 'Email Verification',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
