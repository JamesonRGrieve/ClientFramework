// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, readFileSync } from 'node:fs';
import { compile } from 'tailwindcss';
import { describe, expect, it } from 'vitest';

// The stylesheet as text, from wherever Vitest runs (as themeContrast.test reads it).
const css = existsSync('src/styles/zephyrex.css')
  ? readFileSync('src/styles/zephyrex.css', 'utf8')
  : readFileSync('packages/zephyrex/src/styles/zephyrex.css', 'utf8');

/** The `@layer base { … }` blocks, by brace matching. */
function baseLayers(text: string): string[] {
  const blocks: string[] = [];
  let from = text.indexOf('@layer base {');
  while (from !== -1) {
    let depth = 0;
    let at = text.indexOf('{', from);
    const start = at;
    for (; at < text.length; at += 1) {
      if (text[at] === '{') {
        depth += 1;
      } else if (text[at] === '}') {
        depth -= 1;
      }
      if (depth === 0) {
        break;
      }
    }
    blocks.push(text.slice(start, at + 1));
    from = text.indexOf('@layer base {', at);
  }
  return blocks;
}

/** Tailwind v4's spacing step, which zephyrex.css takes as it is (it never sets --spacing). */
const SPACING_REM = 0.25;
/** h-10, the height controls had before densities. */
const CONTROL_H_REM = 2.5;

/**
 * A variable's value in a block, in rem: a step on the spacing scale (`calc(var(--spacing) * 10)`,
 * the form the style ratchets want) or a plain rem; NaN for anything else, so a new form fails loudly
 * rather than passing unread.
 */
function remOf(block: string, variable: string): number {
  const at = block.indexOf(`${variable}:`);
  const declared = at === -1 ? '' : block.slice(at + variable.length + 1, block.indexOf(';', at)).trim();
  const steps = /^calc\(var\(--spacing\)\s*\*\s*([\d.]+)\)$/u.exec(declared)?.[1];
  if (steps !== undefined) {
    return Number(steps) * SPACING_REM;
  }
  const rem = /^([\d.]+)rem$/u.exec(declared)?.[1];
  return rem === undefined ? Number.NaN : Number(rem);
}

describe('the base styles', () => {
  it('give a plain grid one shrinkable column, at zero specificity, so grid-cols-* still win', () => {
    const rule = /:where\(\.grid\)\s*{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);\s*}/;
    expect(baseLayers(css).some((block) => rule.test(block))).toBe(true);
    // Nowhere outside a base layer, where it would beat Tailwind's utilities.
    expect(css.match(/:where\(\.grid\)/g)).toHaveLength(1);
  });

  it('size controls, cells, cards and skeleton rows by density (sparse, comfortable, compact), comfortable by default', () => {
    const variables = ['--control-h', '--control-h-sm', '--control-py', '--cell-p', '--card-p', '--row-py'];
    const block = (selector: string): string => {
      const at = css.indexOf(`${selector} {`);
      return at === -1 ? '' : css.slice(at, css.indexOf('}', at));
    };
    const comfortable = block(':root');
    const compact = block(":root[data-density='compact']");
    const sparse = block(":root[data-density='sparse']");
    expect(comfortable.length > 0 && compact.length > 0 && sparse.length > 0).toBe(true);
    for (const variable of variables) {
      const sizes = [compact, comfortable, sparse].map((densityBlock) => remOf(densityBlock, variable));
      // Each set in all three, and each density a step tighter (compact) or looser (sparse).
      expect(sizes.every(Number.isFinite), `${variable}: ${sizes.join(', ')}`).toBe(true);
      const [tight = 0, usual = 0, loose = 0] = sizes;
      expect(tight, variable).toBeLessThan(usual);
      expect(loose, variable).toBeGreaterThan(usual);
    }
    // Comfortable is the size the controls always had: h-10.
    expect(remOf(comfortable, '--control-h')).toBe(CONTROL_H_REM);
  });
});

/** The rule `selector { … }` and everything nested in it, by brace matching. */
function blockAt(text: string, selector: string): string {
  const from = text.indexOf(`${selector} {`);
  if (from === -1) {
    return '';
  }
  let depth = 0;
  let at = text.indexOf('{', from);
  for (; at < text.length; at += 1) {
    depth += text[at] === '{' ? 1 : 0;
    depth -= text[at] === '}' ? 1 : 0;
    if (depth === 0) {
      break;
    }
  }
  return text.slice(from, at + 1);
}

describe('the theme tokens behind fixed sizes', () => {
  it('keep the corner radius at 0.5rem, a literal in its own token, not tied to the spacing scale', () => {
    const light = baseLayers(css).find((block) => block.includes('--radius:')) ?? '';
    expect(remOf(light, '--radius')).toBe(0.5);
    expect(light).toMatch(/--radius:\s*0\.5rem;/u);
  });

  it("cap the container at --container-max-width from 1400px, the token's own value, once Tailwind compiles it", async () => {
    const theme = blockAt(css, '@theme');
    const container = blockAt(css, '@utility container');
    expect(/--container-max-width:\s*1400px;/u.test(theme)).toBe(true);
    expect(container).toContain('--theme(--container-max-width)');

    const sheet = `@theme { --container-max-width: 1400px; --breakpoint-sm: 40rem; }\n${container}\n@tailwind utilities;`;
    const built = (await compile(sheet)).build(['container']);
    expect(built).toContain('@media (width >= 1400px)');
    expect(built).not.toContain('--theme(');
  });
});
