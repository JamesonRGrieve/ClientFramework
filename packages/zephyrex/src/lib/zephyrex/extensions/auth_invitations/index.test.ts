// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { authInvitationsExtension } from './index';

describe('authInvitationsExtension', () => {
  it("pairs with the server's auth_invitations extension, and places what it declares", () => {
    expect(entryShape(authInvitationsExtension)).toEqual({
      name: 'auth_invitations',
      serverExtension: 'auth_invitations',
      displayName: 'Invitations',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
