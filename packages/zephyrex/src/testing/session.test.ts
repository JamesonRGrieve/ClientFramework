// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { hasSession } from '@zephyrex/auth';
import { describe, expect, it } from 'vitest';
import { withoutSession, withSession } from './session';

describe('withSession and withoutSession', () => {
  it('start signed in, as the setup leaves every test', () => {
    expect(hasSession()).toBe(true);
  });

  it('sign the test browser out and in again, each with a cleanup that undoes it', () => {
    const signIn = withoutSession();
    expect(hasSession()).toBe(false);
    const signOut = withSession();
    expect(hasSession()).toBe(true);
    signOut();
    expect(hasSession()).toBe(false);
    signIn();
    expect(hasSession()).toBe(true);
  });
});
