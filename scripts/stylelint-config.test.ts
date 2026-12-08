// SPDX-License-Identifier: AGPL-3.0-or-later
// The stylelint config (.stylelintrc.json) accepts Tailwind v4's own syntax, which the standard
// rules read as defects: a --theme() call in a media query, and declarations nested in @media
// inside an @utility (zephyrex.css's container utility). Both rules still catch the real defect.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(__dirname, '..');
const config = JSON.parse(readFileSync(resolve(ROOT, '.stylelintrc.json'), 'utf8'));

/** The rules stylelint reports for this stylesheet under the repo's config. */
async function rules(code: string): Promise<string[]> {
  const { results } = await stylelint.lint({ code, config, configBasedir: ROOT, codeFilename: resolve(ROOT, 'check.css') });
  return results.flatMap((result) => result.warnings.map((warning) => warning.rule));
}

describe('.stylelintrc.json and Tailwind v4 syntax', () => {
  it('accepts --theme() in a media query, and @media nested in an @utility', async () => {
    const found = await rules(`@utility container {
  margin-inline: auto;

  @media (width >= --theme(--breakpoint-sm)) {
    max-width: none;
  }
}
`);
    expect(found).not.toContain('media-query-no-invalid');
    expect(found).not.toContain('no-invalid-position-declaration');
  });

  it('still reports an invalid media query and a declaration at the root', async () => {
    expect(await rules('@media (width == 100px) {\n  a {\n    color: red;\n  }\n}\n')).toContain('media-query-no-invalid');
    expect(await rules('color: red;\n')).toContain('no-invalid-position-declaration');
  });
});
