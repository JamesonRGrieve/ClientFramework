// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Category 2: "use client" boundary — server-only data must not cross.
 *
 * Security invariant: The client dependency graph must have zero intersection
 * with security-sensitive server-only modules. Server Components that pass
 * props to Client Components must not include secrets, tokens, or internal
 * identifiers in the serialized props.
 *
 * This test verifies that Server Components do not pass dangerous props
 * to Client Components.
 */
import { describe, expect, it } from 'vitest';
import { applicationSources, isClientComponent, sourceText } from '../../sourceFiles';

/** A secret-like name used as a prop or a key: `apiKey=`, `password:`, `token=` (not `tokens:`). */
const DANGEROUS_PROP =
  /\b(?:apikey|secret|password|token(?!s?\s*[=:])|privatekey|credential|databaseurl|connectionstring)\s*[=:]/gi;

/** Server Components are the default: no 'use client' directive, and something exported to render. */
const isServerComponent = (path: string): boolean => {
  const source = sourceText(path);
  return !isClientComponent(path) && (source.includes('export default') || source.includes('export function'));
};

describe('"use client" boundary — no secrets in serialized props', () => {
  const serverComponents = applicationSources(['src/app']).filter(isServerComponent);

  it('found server components to test', () => {
    expect(serverComponents.length).toBeGreaterThan(0);
  });

  // A user-facing field named apiKey belongs in a client component, which this scan skips; in a
  // server component any secret-like key is either a leak into the RSC payload or a type that
  // belongs beside the client code that uses it.
  it('server components must not pass secret-like props to client components', () => {
    const violations = serverComponents.flatMap((file) =>
      [...sourceText(file).matchAll(DANGEROUS_PROP)].map((match) => `${file} — passes "${match[0].trim()}"`),
    );
    expect(violations, ['Server components passing secret-like values:', ...violations].join('\n')).toEqual([]);
  });
});

// The config carries components (nav icons, a logo, extensions' pages and slots), which cannot cross
// from a server module to a client one as a prop: passed from the root layout, every page of a
// production build answers 500. The template hands it over in Providers, a client module.
describe('"use client" boundary — the config reaches the shell on the client', () => {
  const PROVIDERS = 'src/app/Providers.tsx';

  it('no server module renders ZephyrexApp or passes it the config', () => {
    const servers = applicationSources(['src/app']).filter((path) => !isClientComponent(path));
    const offenders = servers.filter((path) => {
      const source = sourceText(path);
      return source.includes('<ZephyrexApp') || source.includes('config={');
    });
    expect(offenders).toEqual([]);
  });

  it('Providers is a client module that renders the shell, and the root layout renders Providers', () => {
    expect(isClientComponent(PROVIDERS)).toBe(true);
    expect(sourceText(PROVIDERS)).toContain('<ZephyrexApp config={config}>');
    expect(sourceText('src/app/layout.tsx')).toContain('<Providers>{children}</Providers>');
  });
});
