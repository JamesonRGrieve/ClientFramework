// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { Tooltip, TooltipTrigger } from '../packages/zephyrex/src/components/ui/tooltip';

// `storybook build` succeeds even when preview.tsx throws as it loads, and then every story renders
// blank; loading the module here is what catches that.
describe('Storybook preview', () => {
  it('loads, with the msw loader that serves the stories their mocked API', async () => {
    const { default: preview } = await import('./preview');
    expect(preview.loaders).toHaveLength(1);
    expect(preview.loaders[0]).toBeTypeOf('function');
  });

  it('gives every story the app shell’s TooltipProvider', async () => {
    const { default: preview } = await import('./preview');
    expect(preview.decorators).toHaveLength(1);
    const Story = () => createElement(Tooltip, null, createElement(TooltipTrigger, null, 'Hover me'));
    // Bare, the Tooltip throws; through the decorator it renders its trigger.
    for (const decorate of preview.decorators) {
      render(decorate(Story));
    }
    expect(screen.getByText('Hover me')).toBeInTheDocument();
  });
});
