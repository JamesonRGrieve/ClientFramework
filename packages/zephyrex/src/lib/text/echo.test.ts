// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * The echo guard's own rules. The cases shared with the server's edition (echo_cases.json) are read by
 * echo.cases.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { echoes, echoRatio, trigrams, words } from './echo';

const OVERLAP = 0.6;
const LINE = 'the guard sees the gate';

describe('trigrams', () => {
  it('are each run of three words, once each, in lower case', () => {
    expect([...trigrams('The guard sees the guard sees')]).toEqual(['the guard sees', 'guard sees the', 'sees the guard']);
  });

  it('are none under three words', () => {
    expect(trigrams('').size).toBe(0);
    expect(trigrams('two words').size).toBe(0);
  });

  it('take a curly apostrophe as a plain one, and NFC before anything', () => {
    expect([...trigrams('Don’t you dare')]).toEqual(["don't you dare"]);
    // é decomposed (e + U+0301) and composed are the same word.
    expect([...trigrams('the café opens')]).toEqual([...trigrams('the café opens')]);
  });

  it('split on underscores, dashes and other punctuation, and drop outer apostrophes', () => {
    expect([...trigrams('snake_case—works')]).toEqual(['snake case works']);
    expect([...trigrams("'tis the dogs'")]).toEqual(['tis the dogs']);
    expect([...trigrams('“Hold,” she said.')]).toEqual(['hold she said']);
  });

  it("leave a placeholder's own text out, the words on either side joining", () => {
    const kept = [...trigrams('you roll {{roll_told}} and then wait')];
    expect(kept).toEqual(['you roll and', 'roll and then', 'and then wait']);
  });
});

describe('echoRatio', () => {
  it("is the share of the text's trigrams found in the source", () => {
    expect(echoRatio(LINE, LINE)).toBe(1);
    expect(echoRatio('the guard sees nothing at all', LINE)).toBe(1 / 4);
  });

  it('is 0 for a text under three words or an empty source', () => {
    expect(echoRatio('the guard', LINE)).toBe(0);
    expect(echoRatio(LINE, '')).toBe(0);
  });

  it('counts a repeated trigram once', () => {
    expect(echoRatio('the guard sees the guard sees', 'the guard sees')).toBe(1 / 3);
  });
});

describe('echoes', () => {
  it('is true when any one source holds the overlap or more', () => {
    expect(echoes(LINE, ['something else entirely here', LINE], OVERLAP)).toBe(true);
    expect(echoes('the guard sees nothing at all', [LINE], OVERLAP)).toBe(false);
  });

  it('is false with nothing shared, even at an overlap of 0', () => {
    expect(echoes('two words', [LINE], 0)).toBe(false);
    expect(echoes(LINE, [], OVERLAP)).toBe(false);
  });
});

describe('words', () => {
  it('are what the trigrams are built from: normalised, placeholders out, apostrophes inside only', () => {
    expect(words("_Whispers_ {{name}} don’t 'quote' snake_case 42")).toEqual([
      'whispers',
      "don't",
      'quote',
      'snake',
      'case',
      '42',
    ]);
  });

  it('join letters only across a single apostrophe: two or more part words, and a trailing one is dropped', () => {
    expect(words("rock''n'roll it' a'''b ''")).toEqual(['rock', "n'roll", 'it', 'a', 'b']);
  });
});
