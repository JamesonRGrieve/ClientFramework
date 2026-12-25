// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { activityElementId, linkTo, MESSAGE_PARAM, messageElementId, useLinkedTarget } from './linkedTarget';

/** An element on the page, focusable as a linked item is. */
const item = (): HTMLElement => {
  const element = document.createElement('li');
  element.tabIndex = -1;
  document.body.append(element);
  return element;
};

describe('link targets', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it('names messages and activities, and links to one by its parameter', () => {
    expect(messageElementId('m1')).toBe('message-m1');
    expect(activityElementId('a1')).toBe('activity-a1');
    expect(linkTo('/conversations/c1', MESSAGE_PARAM, 'm 1')).toBe('/conversations/c1?message=m%201');
  });

  it('scrolls to and focuses the linked item once, and leaves the others', () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    const linked = item();
    const { result, rerender } = renderHook(({ on }) => useLinkedTarget(on), { initialProps: { on: true } });
    result.current(linked);
    result.current(linked);
    expect(scrolled).toHaveBeenCalledTimes(1);
    expect(scrolled).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' });
    expect(linked).toHaveFocus();
    rerender({ on: false });
    result.current(item());
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('jumps without the smooth scroll for a user who asks for less motion', () => {
    vi.spyOn(window, 'matchMedia').mockImplementation((media) => ({
      matches: true,
      media,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }));
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    const { result } = renderHook(() => useLinkedTarget(true));
    result.current(item());
    expect(scrolled).toHaveBeenCalledWith({ behavior: 'auto', block: 'center' });
  });
});
