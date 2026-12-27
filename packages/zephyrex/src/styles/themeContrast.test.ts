// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The stylesheet as text, from wherever Vitest runs (this package or the repo root). Not imported:
// an import of it (even with `?raw`) arrived empty under this package's Vitest setup.
const css = existsSync('src/styles/zephyrex.css')
  ? readFileSync('src/styles/zephyrex.css', 'utf8')
  : readFileSync('packages/zephyrex/src/styles/zephyrex.css', 'utf8');

/** The four themes a person can choose (useTheme), each a block of HSL tokens in zephyrex.css. */
// Light's tokens are on `:root, .light`; the block is found by its last selector.
const THEMES = ['.light', '.dark', '.colorblind', '.colorblind-dark'] as const;
/** WCAG 2.1 1.4.11: a control's edge and state against what is next to it. */
const NON_TEXT = 3;
/** WCAG 2.1 1.4.3: small text against its background. */
const TEXT = 4.5;
/** The person colours each theme defines (person-tone's PERSON_TONES). */
const PERSON_COLOURS = 8;

/** A theme's tokens: the last block for that selector that sets --background (the colour tokens). */
function tokensOf(selector: string): Map<string, string> {
  const blocks = [...css.matchAll(/^\s*([:.][\w-]+)\s*{([^}]*)}/gm)].filter(
    ([, name, declarations = '']) => name === selector && declarations.includes('--background:'),
  );
  const body = blocks.at(-1)?.[2] ?? '';
  const tokens = new Map<string, string>();
  // Both groups always take part in a match; the defaults only satisfy noUncheckedIndexedAccess.
  for (const [, name = '', value = ''] of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) {
    tokens.set(name, value.trim());
  }
  return tokens;
}

/** Relative luminance of an `h s% l%` token (WCAG 2.1). */
function luminance(token: string): number {
  const [h = 0, s = 0, l = 0] = token.replaceAll('%', '').split(/\s+/).map(Number);
  const k = (n: number): number => (n + h / 30) % 12;
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number): number => {
    const c = l / 100 - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return c <= 0.039_28 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
}

function contrast(one: string, other: string): number {
  const a = luminance(one);
  const b = luminance(other);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe('theme contrast for controls', () => {
  it.each(THEMES)('%s: an off switch (muted foreground) and an on one (primary) stand out from the page', (theme) => {
    const tokens = tokensOf(theme);
    const background = tokens.get('background') ?? '';
    expect(background).not.toBe('');
    expect(contrast(tokens.get('muted-foreground') ?? '', background)).toBeGreaterThanOrEqual(NON_TEXT);
    expect(contrast(tokens.get('primary') ?? '', background)).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it.each(THEMES)('%s: primary as text (a link) reads on the page and on a card', (theme) => {
    const tokens = tokensOf(theme);
    const text = tokens.get('primary-text') ?? '';
    expect(text).not.toBe('');
    for (const surface of ['background', 'card']) {
      const colour = tokens.get(surface) ?? '';
      expect(colour).not.toBe('');
      expect(contrast(text, colour)).toBeGreaterThanOrEqual(TEXT);
    }
  });

  it.each(THEMES)('%s: each person colour carries its initials and stands out from the page', (theme) => {
    const tokens = tokensOf(theme);
    const background = tokens.get('background') ?? '';
    const initials = tokens.get('person-foreground') ?? '';
    expect(initials).not.toBe('');
    for (let person = 1; person <= PERSON_COLOURS; person += 1) {
      const colour = tokens.get(`person-${String(person)}`) ?? '';
      expect(colour).not.toBe('');
      expect(contrast(colour, initials)).toBeGreaterThanOrEqual(TEXT);
      expect(contrast(colour, background)).toBeGreaterThanOrEqual(NON_TEXT);
    }
  });

  it('measures as WCAG does: black on white is 21:1', () => {
    expect(contrast('0 0% 0%', '0 0% 100%')).toBeCloseTo(21, 5);
  });
});
