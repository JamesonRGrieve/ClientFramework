// SPDX-License-Identifier: AGPL-3.0-or-later
// Checks that dist/ loads under Node's own ESM resolver, not only under a bundler (which
// tolerates extensionless paths and packages without an "exports" map):
//   1. every relative import names a file that exists, and
//   2. every module imports cleanly when executed by plain Node, and
//   3. every module calling a browser-only React hook is marked 'use client', so a server
//      component can render it.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { needsClientDirective } from './client-directive.mts';

// A side-effect stylesheet import (`import 'leaflet/dist/leaflet.css'`) is the consumer's bundler's
// to handle; plain Node has no loader for it. Load it as an empty module so the check judges the
// package's JavaScript, not the stylesheets it asks the bundler for.
const STYLESHEET = /\.(?:css|scss|sass|less)$/;
registerHooks({
  load: (url, context, nextLoad) =>
    STYLESHEET.test(new URL(url).pathname) ? { format: 'module', source: '', shortCircuit: true } : nextLoad(url, context),
});

const DIST = resolve('dist');
const RELATIVE_IMPORT = /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g;

const files = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      walk(full);
    } else if (name.endsWith('.js') || name.endsWith('.d.ts')) {
      files.push(full);
    }
  }
};
walk(DIST);

const relativeName = (file) => file.replace(`${DIST}/`, '');

const broken = [];
for (const file of files) {
  for (const match of readFileSync(file, 'utf8').matchAll(RELATIVE_IMPORT)) {
    const target = resolve(dirname(file), match[1]);
    if (!existsSync(target) || statSync(target).isDirectory()) {
      broken.push(`${relativeName(file)} -> ${match[1]}`);
    }
  }
}

const modules = files.filter((file) => file.endsWith('.js'));
// Modules that only run inside a test runner: `testing/setup` registers Vitest hooks when imported,
// which plain Node can't do. Their relative imports are still checked above.
const RUNNER_ONLY = new Set(['testing/setup.js']);
for (const file of modules) {
  if (needsClientDirective(readFileSync(file, 'utf8'))) {
    broken.push(`${relativeName(file)}: calls a browser-only React hook but is not marked 'use client'`);
  }
}
// Every module imports at once; each failure is listed in the modules' order.
const importable = modules.filter((one) => !RUNNER_ONLY.has(relativeName(one)));
const imported = await Promise.allSettled(importable.map((file) => import(pathToFileURL(file).href)));
for (const [index, outcome] of imported.entries()) {
  if (outcome.status === 'rejected') {
    const error = outcome.reason;
    const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
    broken.push(`${relativeName(importable[index])}: ${message}`);
  }
}

if (broken.length > 0) {
  console.error(`[verify-dist] ${broken.length} problems with dist/:`);
  for (const entry of broken) {
    console.error(`  ${entry}`);
  }
  process.exit(1);
}
console.warn(`[verify-dist] OK: ${files.length} dist files resolve and ${modules.length} modules import under Node`);
