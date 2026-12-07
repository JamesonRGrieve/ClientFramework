// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useDensity } from './useDensity';

const COMPACT = 'compact';
/** The attribute on <html> that the density CSS follows. */
const DENSITY_ATTRIBUTE = 'data-density';

describe('useDensity', () => {
  beforeEach(() => {
    document.cookie = 'density=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    document.documentElement.removeAttribute(DENSITY_ATTRIBUTE);
  });

  it('is comfortable by default, with no attribute on <html>', () => {
    const { result } = renderHook(() => useDensity());
    expect(result.current.density).toBe('comfortable');
    expect(document.documentElement.getAttribute(DENSITY_ATTRIBUTE)).toBeNull();
  });

  it('marks <html> and keeps the choice in the density cookie', () => {
    const { result } = renderHook(() => useDensity());
    act(() => {
      result.current.setDensity(COMPACT);
    });
    expect(document.documentElement.getAttribute(DENSITY_ATTRIBUTE)).toBe(COMPACT);
    expect(document.cookie).toContain('density=compact');
    act(() => {
      result.current.setDensity('sparse');
    });
    expect(document.documentElement.getAttribute(DENSITY_ATTRIBUTE)).toBe('sparse');
    act(() => {
      result.current.setDensity('comfortable');
    });
    expect(document.documentElement.getAttribute(DENSITY_ATTRIBUTE)).toBeNull();
  });

  it('starts from the cookie, or from the server’s read of it', () => {
    document.cookie = 'density=compact; path=/';
    expect(renderHook(() => useDensity()).result.current.density).toBe(COMPACT);
    expect(renderHook(() => useDensity('comfortable')).result.current.density).toBe('comfortable');
  });
});
