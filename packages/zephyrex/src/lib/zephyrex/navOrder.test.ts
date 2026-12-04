// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { orderNav } from './navOrder';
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
