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
import { TooltipProvider as atTooltipProvider } from '@/components/ui/tooltip';
import { useBrowserValue } from 'zephyrex/hooks/useBrowserValue';
import log from 'zephyrex/log';
import { runtimePublicEnv } from 'zephyrex/publicEnv';
import { TooltipProvider } from 'zephyrex/ui/tooltip';
import { cn } from 'zephyrex/utils';
import { TooltipProvider as sourceTooltipProvider } from '../packages/zephyrex/src/components/ui/tooltip';
import { useBrowserValue as sourceUseBrowserValue } from '../packages/zephyrex/src/hooks/useBrowserValue';
import sourceLog from '../packages/zephyrex/src/lib/log';
import { runtimePublicEnv as sourceRuntimePublicEnv } from '../packages/zephyrex/src/lib/zephyrex/publicEnv';
import { cn as sourceCn } from '../packages/zephyrex/src/lib/utils';

describe('zephyrex resolves to its source under test', () => {
  it.each([
    ['zephyrex/utils', cn, sourceCn],
    ['zephyrex/log', log, sourceLog],
    ['zephyrex/publicEnv', runtimePublicEnv, sourceRuntimePublicEnv],
    ['zephyrex/hooks/* (a wildcard export)', useBrowserValue, sourceUseBrowserValue],
    ['zephyrex/ui/tooltip (its own @/lib/utils)', TooltipProvider, sourceTooltipProvider],
    ['@/components/ui/tooltip from a template-project test', atTooltipProvider, sourceTooltipProvider],
  ])('%s', (_specifier, fromPackage: unknown, fromSource: unknown) => {
    expect(typeof fromSource).toBe('function');
    expect(fromPackage).toBe(fromSource);
  });
});
