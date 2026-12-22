// SPDX-License-Identifier: AGPL-3.0-or-later
import path from 'path';
import { defineConfig, type TestProjectInlineConfiguration } from 'vitest/config';

const SETUP = path.resolve(__dirname, './vitest.setup.ts');
const ZEPHYREX_DIR = path.resolve(__dirname, 'packages/zephyrex');

// Bundler-targeted packages (they import next/navigation, next/server, ...): let vite resolve them
// the way Next does instead of handing them to Node's loader.
const BUNDLER_PACKAGES = ['zephyrex', '@zephyrex/auth', '@jgrieve/forms'];

// Component tests (.test.tsx) run in jsdom; every other test (.test.ts) in plain Node, which spares
// it the DOM's set-up (about half of a jsdom file's time). A .test.ts that needs a DOM (a hook under
// renderHook, a client reading document.cookie) says so on its second line, under the licence
// header: `// @vitest-environment jsdom`. Without it, it fails with "document is not defined".
const COMPONENT_TESTS = '**/*.test.tsx';
const LOGIC_TESTS = '**/*.test.ts';

interface Root {
  /** The project name; the node project is `<name>:node`. */
  name: string;
  /** What test paths (and `@/`) are relative to. */
  dir: string;
  /** Where the tests are under it: `src` for one package, or a glob over several packages' sources. */
  sources?: string;
  logicExtras?: string[];
  exclude?: string[];
}

/** One root's two test projects (components in jsdom, logic in node), and what `@` means in them. */
const projects = ({ name, dir, sources = 'src', logicExtras = [], exclude = [] }: Root): TestProjectInlineConfiguration[] =>
  (
    [
      [name, 'jsdom', [`${sources}/${COMPONENT_TESTS}`]],
      [`${name}:node`, 'node', [`${sources}/${LOGIC_TESTS}`, ...logicExtras]],
    ] as const
  ).map(([projectName, environment, include]) => ({
    extends: true,
    test: {
      name: projectName,
      root: dir,
      include: [...include],
      exclude: [...exclude, '**/node_modules/**', '**/dist/**'],
      environment,
      setupFiles: [SETUP],
      globals: true,
      server: { deps: { inline: BUNDLER_PACKAGES } },
    },
    // `@/` is each source tree's own. zephyrex's files mean zephyrex/src, from whichever project
    // loads them (`zephyrex` by name resolves to its source, below), so a template-project test
    // (scripts/, .storybook/) that loads zephyrex's tooltip.tsx gets zephyrex's `@/lib/utils`. Every
    // other file means its project's src first, then zephyrex's for what only zephyrex has, as
    // tsconfig.json's paths do. A plain alias maps `@` one way per project and sends zephyrex's own
    // imports into the template's or the extensions' tree.
    plugins: [
      {
        name: 'source-tree-at-alias',
        enforce: 'pre' as const,
        async resolveId(source: string, importer: string | undefined) {
          if (!source.startsWith('@/')) return null;
          const rest = source.slice('@/'.length);
          const fromZephyrex = importer?.startsWith(`${ZEPHYREX_DIR}${path.sep}`) === true;
          const roots = fromZephyrex || dir === ZEPHYREX_DIR ? [ZEPHYREX_DIR] : [dir, ZEPHYREX_DIR];
          for (const root of roots) {
            const resolved = await this.resolve(path.join(root, 'src', rest), importer, { skipSelf: true });
            if (resolved !== null) return resolved;
          }
          return null;
        },
      },
    ],
  }));

// A niced run on a saturated runner disk can take seconds to load a module or ICU data the first
// time (serverTime's first toLocaleString took over 5 s under ionice -c3), so the 5 s defaults
// fail tests that pass in milliseconds on a rerun. Every run gets the long limits, not only gates.
const SLOW_DISK_TIMEOUT_MS = 30_000;

// `ZC_PROFILE=<dir> vitest run ...` writes a V8 CPU profile per worker into <dir>, to find where a
// run's time goes (module loading, the environment, the tests). Projects take execArgv only from here.
const PROFILE_DIR = process.env['ZC_PROFILE'];

// `zephyrex` by name resolves to its source, as it does for tsc (tsconfig.json's customConditions),
// not to the dist/ last compiled: packages/zephyrex/package.json's `zephyrex-source` condition.
// Setting conditions replaces Vite's defaults, so they are restated after it: the client list for
// jsdom projects, the server list for node ones.
const ZEPHYREX_SOURCE = 'zephyrex-source';

export default defineConfig({
  resolve: { conditions: [ZEPHYREX_SOURCE, 'module', 'browser', 'development|production'] },
  ssr: { resolve: { conditions: [ZEPHYREX_SOURCE, 'module', 'node', 'development|production'] } },
  test: {
    testTimeout: SLOW_DISK_TIMEOUT_MS,
    hookTimeout: SLOW_DISK_TIMEOUT_MS,
    ...(PROFILE_DIR === undefined ? {} : { execArgv: ['--cpu-prof', `--cpu-prof-dir=${PROFILE_DIR}`] }),
    projects: [
      // The template app, and the workspace's own tooling (build scripts, Storybook).
      ...projects({
        name: 'template',
        dir: path.resolve(__dirname),
        logicExtras: ['scripts/**/*.test.ts', '.storybook/**/*.test.ts'],
      }),
      // zephyrex has its own `@/`; no other package uses one, so they share one project pair:
      // one Vite server for all of them instead of one each (exp4, 2026-12-05: 337 s against 367 s
      // with a pair per package). A failure still names its package: `extensions  rota/src/...`.
      ...projects({ name: 'zephyrex', dir: ZEPHYREX_DIR }),
      ...projects({
        name: 'extensions',
        dir: path.resolve(__dirname, 'packages'),
        sources: '*/src',
        exclude: ['zephyrex/**'],
      }),
    ],
  },
});
