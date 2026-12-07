// SPDX-License-Identifier: AGPL-3.0-or-later
// knip: unused files, exports and dependencies. A package's entry points are read from its
// package.json `exports` map, so a new subpath (`./publicEnv`, `./next-config`, ...) is an entry the
// moment it is published, with no list here to keep in step.
import { globSync, readFileSync } from 'node:fs';
import type { KnipConfig } from 'knip';

type ExportTarget = string | { default?: string; import?: string } | null;

/** The source globs behind a package's published modules: `./dist/a/*.js` -> `src/a/**\/*.{ts,tsx}`. */
function exportedSources(packageDir: string): string[] {
  const manifest = JSON.parse(readFileSync(`${packageDir}/package.json`, 'utf8')) as {
    exports?: Record<string, ExportTarget>;
  };
  return Object.values(manifest.exports ?? {})
    .map((target) => (typeof target === 'string' ? target : (target?.default ?? target?.import)))
    .filter((target): target is string => target?.startsWith('./dist/') === true && target.endsWith('.js'))
    .map((target) => `src/${target.slice('./dist/'.length, -'.js'.length).replaceAll('*', '**/*')}.{ts,tsx}`);
}

const TESTS_AND_STORIES = ['src/**/*.stories.{ts,tsx}', 'src/**/*.test.{ts,tsx}'];

const packages = Object.fromEntries(
  globSync('packages/*/package.json')
    .sort()
    .map((manifest) => manifest.slice(0, -'/package.json'.length))
    .map((dir) => [
      dir,
      {
        entry: [...exportedSources(dir), ...TESTS_AND_STORIES],
        project: ['src/**/*.{ts,tsx}', '!src/**/*.d.ts'],
        // The app shell is vendored whole; its unused pieces are not this repo's to prune.
        ...(dir === 'packages/zephyrex' ? { ignore: ['src/components/appwrapper/**'] } : {}),
      },
    ]),
);

const config: KnipConfig = {
  workspaces: {
    '.': {
      entry: [
        'src/app/**/{page,layout,template,error,loading,not-found,route,default,head,manifest,sitemap,robots,opengraph-image,twitter-image,icon,apple-icon}.{ts,tsx,js,jsx}',
        'src/app/**/{global-error,_app,_document}.{ts,tsx,js,jsx}',
        'src/app/sw.ts',
        'src/proxy.{ts,tsx,js,jsx}',
        'next.config.js',
        'postcss.config.js',
        'tailwind.config.js',
        'vitest.config.ts',
        'vitest.setup.ts',
        'server-wrapper.js',
        'scripts/**/*.{mjs,js,ts}',
        '.storybook/main.{ts,tsx,js,jsx}',
        '.storybook/preview.{ts,tsx,js,jsx}',
        // Reached only through a webpack alias in .storybook/main.ts, which knip does not follow.
        '.storybook/redirect-boundary.tsx',
        '.storybook/**/*.test.ts',
        'src/**/*.test.{ts,tsx}',
      ],
      project: ['src/**/*.{ts,tsx,js,jsx}', '!src/**/*.d.ts'],
      // knip's Playwright plugin finds only playwright.config.*; the standalone config (specs against
      // the built server, `pnpm test:e2e:standalone`) is named here so its specs count as entries too.
      playwright: { config: ['playwright.config.ts', 'playwright.standalone.config.ts'] },
    },
    ...packages,
  },
  // Dependencies used where knip cannot see the use.
  ignoreDependencies: [
    // Tailwind's and Lightning CSS's per-platform native builds.
    '@tailwindcss/oxide-*',
    'lightningcss-*',
    // Run by binary path: biome-ratchet calls ./node_modules/.bin/biome, compile-package runs
    // `pnpm exec tsc-alias`.
    '@biomejs/biome',
    'tsc-alias',
    // Next's image optimiser loads it at run time (and the Dockerfile installs it).
    'sharp',
    // packages/zephyrex depends on it itself; the root entry only lets vitest.setup.ts's
    // vi.mock('cookies-next') resolve under pnpm, for every package's tests.
    'cookies-next',
    // .storybook/main.ts adds it only when STORYBOOK_COVERAGE=1 (coverage runs); knip's Storybook
    // plugin reads main.ts with that unset, so it never sees the addon in use.
    '@storybook/addon-coverage',
  ],
  ignoreBinaries: ['docker-compose'],
  // server-wrapper.js is copied beside Next's standalone server.js (Dockerfile) and requires it
  // there; in the source tree that file does not exist until `next build` writes it.
  ignoreUnresolved: [/^\.\/server$/],
};

export default config;
