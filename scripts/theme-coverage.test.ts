// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { countLiterals } from './theme-coverage.mjs';

describe('theme-coverage: hard-coded literals in a stylesheet', () => {
  it('takes a custom-property definition as a token wherever it stands', () => {
    for (const css of [
      ':root {\n  --radius: 0.5rem;\n  --ring: #3b82f6;\n}',
      '@theme {\n  --spacing-gutter: 12px;\n}',
      '.dark { --surface: hsl(0 0% 10%); }',
      "[data-density='compact'] {\n  --row-gap: 0.25rem;\n  --radius: 4px\n}",
    ]) {
      expect(countLiterals(css), css).toEqual({ colors: 0, spacing: 0 });
    }
  });

  it('still counts a literal in a property use', () => {
    expect(countLiterals('.card { padding: 0.5rem; }')).toEqual({ colors: 0, spacing: 1 });
    expect(countLiterals('.card { color: #fff; }')).toEqual({ colors: 1, spacing: 0 });
    expect(countLiterals(':root { --pad: 1rem; margin: 0.5rem; }')).toEqual({ colors: 0, spacing: 1 });
  });

  it('counts a var() fallback, which is a use, not a definition', () => {
    expect(countLiterals('.row { gap: var(--row-gap, 8px); }')).toEqual({ colors: 0, spacing: 1 });
  });

  it('leaves out zeros, 1px borders and comments', () => {
    expect(countLiterals('.a { margin: 0; border: 1px solid; } /* padding: 4px */')).toEqual({ colors: 0, spacing: 0 });
  });
});
