// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ScrollArea } from './scroll-area';

describe('ScrollArea', () => {
  it('shows its content in a box that scrolls, with no native bar beside it', () => {
    const view = render(
      <ScrollArea className='h-20' viewportClassName='p-2'>
        <p>Row one</p>
      </ScrollArea>,
    );
    const viewport = view.getByText('Row one').closest('[data-radix-scroll-area-viewport]');
    expect(viewport).toHaveClass('p-2');
    expect(viewport?.parentElement).toHaveClass('h-20', 'overflow-hidden');
  });

  it('draws no bar while nothing scrolls', () => {
    const view = render(
      <ScrollArea className='h-20'>
        <p>Row one</p>
      </ScrollArea>,
    );
    expect(view.container.querySelector('[data-orientation="vertical"]')).toBeNull();
  });
});
