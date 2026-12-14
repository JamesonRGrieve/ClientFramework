// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://app.example.com/"}
import { deleteCookie, getCookie } from 'cookies-next/client';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ACTIVE_TEAM_COOKIE,
  activeTeamId,
  clearCookie,
  cookieDomainOptions,
  setActiveTeam,
  teamToActivate,
} from './cookies';
import { PUBLIC_ENV_COOKIE, publicEnvCookieValue } from './publicEnv';

describe('the active team', () => {
  afterEach(() => {
    deleteCookie(ACTIVE_TEAM_COOKIE);
  });

  it('is kept in the auth-team cookie, and none is null', () => {
    expect(activeTeamId()).toBeNull();
    setActiveTeam('t1');
    expect(getCookie(ACTIVE_TEAM_COOKIE)).toBe('t1');
    expect(activeTeamId()).toBe('t1');
    setActiveTeam('');
    expect(activeTeamId()).toBeNull();
  });
});

describe('clearCookie', () => {
  it('forgets a host-only cookie set on /', () => {
    document.cookie = 'invitation=code-1; path=/; SameSite=Lax';
    expect(getCookie('invitation')).toBe('code-1');
    clearCookie('invitation');
    expect(getCookie('invitation')).toBeUndefined();
  });
});

describe('cookieDomainOptions', () => {
  const instance = (values: Record<string, string>): void => {
    document.cookie = `${PUBLIC_ENV_COOKIE}=${encodeURIComponent(publicEnvCookieValue(values))}; path=/`;
  };

  afterEach(() => {
    document.cookie = `${PUBLIC_ENV_COOKIE}=; path=/; max-age=0`;
  });

  it('shares cookies across subdomains only when the instance has a cookie domain', () => {
    instance({ COOKIE_DOMAIN: '.example.com' });
    expect(cookieDomainOptions()).toEqual({ domain: '.example.com' });
    instance({});
    expect(cookieDomainOptions()).toEqual({});
  });

  it('ignores a cookie domain the page is not under, as a subdomain’s planted cookie would carry', () => {
    instance({ COOKIE_DOMAIN: 'evil.example' });
    expect(cookieDomainOptions()).toEqual({});
  });
});

describe('teamToActivate', () => {
  it('keeps an active team the user still belongs to', () => {
    expect(teamToActivate(['t1', 't2'], 't2')).toBeNull();
  });

  it('falls back to the first team, or none, otherwise', () => {
    expect(teamToActivate(['t1', 't2'], 'gone')).toBe('t1');
    expect(teamToActivate(['t1'], undefined)).toBe('t1');
    expect(teamToActivate(['t1'], '')).toBe('t1');
    expect(teamToActivate([], 'gone')).toBe('');
  });
});
