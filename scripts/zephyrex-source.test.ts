// SPDX-License-Identifier: AGPL-3.0-or-later
// The template and the extension packages import zephyrex by name. Under test that name must reach
// zephyrex's source, as tsc's does (the `zephyrex-source` export condition), not whatever dist/ was
// last compiled: a stale dist would test yesterday's code, and a missing one would fail to load.
// The same function object from both paths proves one module, not a compiled copy (checked to be a
// function first, so a renamed export cannot pass as undefined on both sides). tooltip.tsx imports
// `@/lib/utils`, which must mean zephyrex's own src when a template-project test loads it (scripts/
// here, .storybook/ for the Storybook preview); and `@/components/...` from such a test reaches
// zephyrex's, as tsconfig.json's paths do, since the template has no src/components.
import { describe, expect, it } from 'vitest';
import { useBrowserValue } from 'zephyrex/hooks/useBrowserValue';
import log from 'zephyrex/log';
import { runtimePublicEnv } from 'zephyrex/publicEnv';
import { TooltipProvider } from 'zephyrex/ui/tooltip';
import { cn } from 'zephyrex/utils';

// The source side loads by path at run time. Static imports of both names would read, to the
// import plugin's resolver, as one module imported twice, which is exactly what this test proves.
const [sourceTooltip, atTooltip, sourceHooks, sourceLog, sourceEnv, sourceUtils] = await Promise.all([
  import('../packages/zephyrex/src/components/ui/tooltip'),
  import('@/components/ui/tooltip'),
  import('../packages/zephyrex/src/hooks/useBrowserValue'),
  import('../packages/zephyrex/src/lib/log'),
  import('../packages/zephyrex/src/lib/zephyrex/publicEnv'),
  import('../packages/zephyrex/src/lib/utils'),
]);

describe('zephyrex resolves to its source under test', () => {
  it.each([
    ['zephyrex/utils', cn, sourceUtils.cn],
    ['zephyrex/log', log, sourceLog.default],
    ['zephyrex/publicEnv', runtimePublicEnv, sourceEnv.runtimePublicEnv],
    ['zephyrex/hooks/* (a wildcard export)', useBrowserValue, sourceHooks.useBrowserValue],
    ['zephyrex/ui/tooltip (its own @/lib/utils)', TooltipProvider, sourceTooltip.TooltipProvider],
    ['@/components/ui/tooltip from a template-project test', atTooltip.TooltipProvider, sourceTooltip.TooltipProvider],
  ])('%s', (_specifier, fromPackage: object, fromSource: object) => {
    expect(typeof fromSource).toBe('function');
    expect(fromPackage).toBe(fromSource);
  });
});
