// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { entryShape } from '../entryShape';
import { authDevicePairingExtension } from './index';

describe('authDevicePairingExtension', () => {
  it("pairs with the server's auth_device_pairing extension, and places what it declares", () => {
    expect(entryShape(authDevicePairingExtension)).toEqual({
      name: 'auth_device_pairing',
      serverExtension: 'auth_device_pairing',
      displayName: 'Device Pairing',
      pages: [],
      nav: [],
      tabs: [],
    });
  });
});
