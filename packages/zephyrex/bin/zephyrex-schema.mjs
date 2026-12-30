#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// zephyrex-schema: an app's zod models from the server's GraphQL schema. The command itself is
// src/lib/schema/cli.ts (run `zephyrex-schema` with no options for its usage); this gives it Node's
// file system, network, environment and console.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { main } from '../dist/lib/schema/cli.js';

process.exitCode = await main(process.argv.slice(2), {
  readText: (path) => readFile(path, 'utf8'),
  writeText: async (path, text) => {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, text);
  },
  fetch,
  env: process.env,
  log: (line) => {
    console.log(line);
  },
  error: (line) => {
    console.error(line);
  },
});
