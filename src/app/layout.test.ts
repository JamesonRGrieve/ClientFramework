// SPDX-License-Identifier: AGPL-3.0-or-later
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const APP = fileURLToPath(new URL('.', import.meta.url));
const CLIENT = /^\s*(\/\/[^\n]*\n\s*)*['"]use client['"]/;

const sources = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sources(join(dir, entry.name))
      : /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
        ? [join(dir, entry.name)]
        : [],
  );

// The config carries components (nav icons, extensions' pages and slots). A server module that hands
// it to the client shell fails only in a production build, where every page answers 500.
describe('the template hands its config to the shell on the client', () => {
  it('renders ZephyrexApp only from client modules', () => {
    const servers = sources(APP).filter((file) => !CLIENT.test(readFileSync(file, 'utf8')));
    const offenders = servers.filter((file) => /<ZephyrexApp\b|\bconfig=\{/.test(readFileSync(file, 'utf8')));
    expect(offenders.map((file) => file.slice(APP.length))).toEqual([]);
  });

  it('keeps the shell in Providers, a client module the root layout renders', () => {
    const providers = readFileSync(join(APP, 'Providers.tsx'), 'utf8');
    expect(providers).toMatch(CLIENT);
    expect(providers).toContain('<ZephyrexApp config={config}>');
    expect(readFileSync(join(APP, 'layout.tsx'), 'utf8')).toContain('<Providers>{children}</Providers>');
  });
});
