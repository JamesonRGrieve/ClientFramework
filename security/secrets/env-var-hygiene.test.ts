// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Category 2: Environment variable hygiene.
 *
 * Security invariant: Server-only secrets must never appear in NEXT_PUBLIC_*
 * variables, client bundles, RSC payloads, or static HTML. The NEXT_PUBLIC_
 * prefix makes variables available to client JavaScript.
 */
import { readdirSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { clientComponents, sourceText } from '../sourceFiles';

const SECRET_PATTERNS = [
  /secret/i,
  /password/i,
  /private_key/i,
  /api_key/i,
  /jwt_secret/i,
  /database_url/i,
  /db_password/i,
  /encryption_key/i,
  /signing_key/i,
  /client_secret/i,
  /oauth_secret/i,
  /smtp_password/i,
  /redis_password/i,
  /mongo_uri/i,
  /postgres_uri/i,
];

function findEnvFiles(): string[] {
  const candidates = ['.env', '.env.local', '.env.development', '.env.production', '.env.test'];
  const present = new Set(readdirSync('.'));
  return candidates.filter((name) => present.has(name));
}

describe('Environment variable hygiene', () => {
  it('NEXT_PUBLIC_* must not contain secret-like variable names', () => {
    const violations: string[] = [];

    for (const envFile of findEnvFiles()) {
      const lines = sourceText(envFile).split('\n');
      for (const [i, raw] of lines.entries()) {
        const line = raw.trim();
        if (!line.startsWith('NEXT_PUBLIC_')) {
          continue;
        }
        const varName = line.split('=')[0] ?? '';
        for (const pattern of SECRET_PATTERNS) {
          if (pattern.test(varName)) {
            violations.push(`${envFile}:${i + 1} — ${varName} looks like a secret but has NEXT_PUBLIC_ prefix`);
          }
        }
      }
    }

    expect(
      violations,
      [
        'SECRET EXPOSURE: NEXT_PUBLIC_ variables containing secret-like names:',
        ...violations,
        'NEXT_PUBLIC_ variables are embedded in client JavaScript bundles.',
      ].join('\n'),
    ).toHaveLength(0);
  });

  it('source code must not reference server-only env vars in client components', () => {
    const violations: string[] = [];
    const serverOnlyEnvVars = [
      'JWT_SECRET',
      'DATABASE_URL',
      'DB_PASSWORD',
      'API_SECRET',
      'ENCRYPTION_KEY',
      'OAUTH_CLIENT_SECRET',
    ];

    for (const file of clientComponents()) {
      const source = sourceText(file);
      for (const envVar of serverOnlyEnvVars) {
        if (source.includes(envVar)) {
          violations.push(`${file} — client component references server-only ${envVar}`);
        }
      }
    }

    expect(
      violations,
      ['SECRET EXPOSURE: Client components reference server-only env vars:', ...violations].join('\n'),
    ).toHaveLength(0);
  });
});
