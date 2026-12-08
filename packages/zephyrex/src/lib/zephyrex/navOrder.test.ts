// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { navForRole, orderNav } from './navOrder';
import type { NavItemDefinition } from './types';

const item = (url: string): NavItemDefinition => ({ title: url.slice(1), url });
const urls = (items: readonly NavItemDefinition[]): string[] => items.map((entry) => entry.url);
const ITEMS = ['/home', '/people', '/calendar', '/plans'].map(item);

describe('orderNav', () => {
  it('leaves the entries as they are with no order or hidden list', () => {
    expect(urls(orderNav(ITEMS, {}))).toEqual(['/home', '/people', '/calendar', '/plans']);
  });

  it('puts the named urls first, in their order, and the rest after where they were', () => {
    expect(urls(orderNav(ITEMS, { order: ['/plans', '/people', '/missing'] }))).toEqual([
      '/plans',
      '/people',
      '/home',
      '/calendar',
    ]);
  });

  it('drops the hidden urls, even when the order names them', () => {
    expect(urls(orderNav(ITEMS, { order: ['/calendar', '/home'], hidden: ['/calendar'] }))).toEqual([
      '/home',
      '/people',
      '/plans',
    ]);
  });

  it('keeps one entry per url, the first listed, so the app’s own replaces an extension’s', () => {
    const own = { title: 'People', url: '/genealogy', group: 'People' };
    const extension = { title: 'Family tree', url: '/genealogy' };
    const nav = orderNav([item('/home'), own, extension, item('/home')], {});
    expect(nav).toEqual([item('/home'), own]);
  });
});

describe('navForRole', () => {
  const NONE = { isAdmin: false, isSuperAdmin: false, isRoot: false };
  const ADMIN = { isAdmin: true, isSuperAdmin: false, isRoot: false };
  const SUPERADMIN = { isAdmin: true, isSuperAdmin: true, isRoot: false };
  const ROOT = { isAdmin: false, isSuperAdmin: false, isRoot: true };
  const SETTINGS = '/settings';
  const PROFILE = '/settings/profile';
  const NAV: NavItemDefinition[] = [
    item('/home'),
    { ...item('/members'), role: 'admin' },
    { ...item('/root'), role: 'superadmin' },
    { ...item(SETTINGS), children: [item(PROFILE), { ...item('/settings/billing'), role: 'admin' }] },
    { ...item('/ops'), role: 'root' },
  ];

  it('shows an entry gated on a role only to someone holding it, as RequireRole decides', () => {
    expect(urls(navForRole(NAV, NONE))).toEqual(['/home', SETTINGS]);
    expect(urls(navForRole(NAV, ADMIN))).toEqual(['/home', '/members', SETTINGS]);
    expect(urls(navForRole(NAV, SUPERADMIN))).toEqual(['/home', '/members', '/root', SETTINGS]);
  });

  it('shows an entry gated on root only to the ROOT account, whatever its team role', () => {
    expect(urls(navForRole(NAV, ROOT))).toEqual(['/home', SETTINGS, '/ops']);
    expect(urls(navForRole(NAV, { ...SUPERADMIN, isRoot: true }))).toEqual(['/home', '/members', '/root', SETTINGS, '/ops']);
  });

  it('gates children on their own role, and hides them with a gated parent', () => {
    expect(urls(navForRole(NAV, NONE)[1]?.children ?? [])).toEqual([PROFILE]);
    expect(urls(navForRole(NAV, ADMIN)[2]?.children ?? [])).toEqual([PROFILE, '/settings/billing']);
    const gatedParent: NavItemDefinition = { ...item('/admin'), role: 'admin', children: [item('/admin/health')] };
    expect(navForRole([gatedParent], NONE)).toEqual([]);
  });

  it('leaves the definitions it was given as they were', () => {
    navForRole(NAV, NONE);
    expect(NAV[3]?.children).toHaveLength(2);
  });
});
