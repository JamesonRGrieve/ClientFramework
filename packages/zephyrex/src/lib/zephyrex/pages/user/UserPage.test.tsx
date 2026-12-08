// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ManagementSections } from '../../ManagementTabRegistry';
import { UserPage } from './UserPage';
import { UserPages } from './UserPages';

/** What UserPage hands UserPages for `slug`, with the environment as the test set it. */
const pagesFor = async (slug?: string[]): Promise<unknown> =>
  UserPage({ params: Promise.resolve(slug === undefined ? {} : { slug }) });

/** The Suspense UserPage returns, holding UserPages with these props. */
const holding = (props: Record<string, unknown>): object => ({ props: { children: { type: UserPages, props } } });

describe('UserPage', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('passes the route, the extensions’ account sections and an open sign-up by default', async () => {
    vi.stubEnv('REGISTRATION_MODE', '');
    expect(await pagesFor(['login'])).toMatchObject(
      holding({ slug: ['login'], signupOpen: true, waitlistPath: undefined, sections: { type: ManagementSections } }),
    );
  });

  it('reads no slug as the root of /user', async () => {
    expect(await pagesFor()).toMatchObject(holding({ slug: [] }));
  });

  it('offers sign-in only, with the waitlist page, while sign-up is closed', async () => {
    vi.stubEnv('REGISTRATION_MODE', 'closed');
    vi.stubEnv('SIGNUP_DISABLED_PATH', ' /waitlist ');
    expect(await pagesFor([])).toMatchObject(holding({ signupOpen: false, waitlistPath: '/waitlist' }));
  });

  it('links no waitlist that is not a page of this app', async () => {
    vi.stubEnv('REGISTRATION_MODE', 'closed');
    for (const elsewhere of ['https://example.com/waitlist', '//example.com/waitlist', 'waitlist', '']) {
      vi.stubEnv('SIGNUP_DISABLED_PATH', elsewhere);
      expect(await pagesFor([])).toMatchObject(holding({ signupOpen: false, waitlistPath: undefined }));
    }
  });

  it('keeps sign-up open, with no waitlist, in the other modes', async () => {
    vi.stubEnv('SIGNUP_DISABLED_PATH', '/waitlist');
    for (const mode of ['open', 'invite', 'sso', 'unknown']) {
      vi.stubEnv('REGISTRATION_MODE', mode);
      expect(await pagesFor([])).toMatchObject(holding({ signupOpen: true, waitlistPath: undefined }));
    }
  });
});
