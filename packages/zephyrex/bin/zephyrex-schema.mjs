#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// zephyrex-schema: an app's zod models from the server's GraphQL schema. The command itself is
// src/lib/schema/cli.ts (run `zephyrex-schema` with no options for its usage); this gives it Node's
// file system, network, environment and console.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { main } from '../dist/lib/schema/cli.js';

// The paths are the ones the person running the command named (--from, --out, --save): reading and
// writing them is the command's job, so the non-literal-path rule is set aside for these three calls.
process.exitCode = await main(process.argv.slice(2), {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- a path named on the command line
  readText: (path) => readFile(path, 'utf8'),
  writeText: async (path, text) => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a path named on the command line
    await mkdir(dirname(path), { recursive: true });
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- a path named on the command line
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
