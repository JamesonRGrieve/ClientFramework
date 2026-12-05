// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig } from '@playwright/test';

/**
 * End-to-end checks against the production build, served by the standalone server the way a deploy
 * runs it: run `pnpm build` first. Two servers from the one build differ only in their runtime env, so
 * a spec can prove a setting reaches the built proxy (the sign-up gate's REGISTRATION_MODE). HTTP only,
 * no browser and no API: the specs assert on what the proxy answers.
 */
const CLOSED_PORT = Number(process.env['E2E_STANDALONE_CLOSED_PORT'] ?? 1131);
const OPEN_PORT = Number(process.env['E2E_STANDALONE_OPEN_PORT'] ?? 1132);
const SERVER = 'node .next/standalone/server.js';

const serverEnv = (port: number): Record<string, string> => ({
  PORT: String(port),
  HOSTNAME: '127.0.0.1',
  NODE_ENV: 'production',
  APP_URI: `http://127.0.0.1:${port}`,
  // No API: the sign-up gate answers before any page would call one.
  API_URI: 'http://127.0.0.1:9',
});

export default defineConfig({
  testDir: './e2e-standalone',
  fullyParallel: true,
  forbidOnly: (process.env['CI'] ?? '') !== '',
  reporter: 'list',
  webServer: [
    {
      command: SERVER,
      url: `http://127.0.0.1:${CLOSED_PORT}/`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: { ...serverEnv(CLOSED_PORT), REGISTRATION_MODE: 'closed', SIGNUP_DISABLED_PATH: '/waitlist' },
    },
    {
      command: SERVER,
      url: `http://127.0.0.1:${OPEN_PORT}/`,
      timeout: 60_000,
      reuseExistingServer: false,
      env: serverEnv(OPEN_PORT),
    },
  ],
  metadata: { closedOrigin: `http://127.0.0.1:${CLOSED_PORT}`, openOrigin: `http://127.0.0.1:${OPEN_PORT}` },
});
