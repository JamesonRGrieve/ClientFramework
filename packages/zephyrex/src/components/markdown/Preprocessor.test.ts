// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import textToMarkdown from './Preprocessor';

const FENCE = '```';

describe('textToMarkdown', () => {
  it('leaves text without a fence as one markdown segment, inline code included', () => {
    expect(textToMarkdown('Run `pnpm test` first.')).toEqual([{ type: undefined, content: 'Run `pnpm test` first.' }]);
  });

  it('splits a fenced block out of the text around it', () => {
    expect(textToMarkdown(`Before\n${FENCE}ts\nconst a = 1;\n${FENCE}\nAfter`)).toEqual([
      { type: undefined, content: 'Before\n' },
      { type: 'codeblock', content: 'ts\nconst a = 1;\n' },
      { type: undefined, content: '\nAfter' },
    ]);
  });

  it('drops the empty text before a block that opens the message', () => {
    expect(textToMarkdown(`${FENCE}sh\nls\n${FENCE}`)).toEqual([{ type: 'codeblock', content: 'sh\nls\n' }]);
  });

  it('keeps an escaped fence in its text, backslash included', () => {
    expect(textToMarkdown(`Write \\${FENCE} to show a fence.`)).toEqual([
      { type: undefined, content: `Write \\${FENCE} to show a fence.` },
    ]);
  });

  it('keeps a literal acute accent as it was', () => {
    // The escape used '´' as its placeholder, so this came back as an escaped fence.
    expect(textToMarkdown('Café ´ and touché')).toEqual([{ type: undefined, content: 'Café ´ and touché' }]);
  });

  it('keeps an acute accent inside a block too', () => {
    expect(textToMarkdown(`${FENCE}\n'´'\n${FENCE}`)).toEqual([{ type: 'codeblock', content: "\n'´'\n" }]);
  });

  it('closes a block left open at the end of the text', () => {
    expect(textToMarkdown(`Text\n${FENCE}js\nopen`)).toEqual([
      { type: undefined, content: 'Text\n' },
      { type: 'codeblock', content: 'js\nopen' },
    ]);
  });
});
