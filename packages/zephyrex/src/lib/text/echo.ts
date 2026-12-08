// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Whether a model's output only echoes a text it was given (a prompt's instruction, the person's own line, the story
 * so far), by shared word trigrams, no model call. Twin of the server ai extension's echo guard: both are held to the
 * same case file (echo_cases.json, server-framework's own, copied beside this module from its main at 8ca421cb), so the
 * two editions can't drift.
 *
 * Words are taken alike in both: NFC, lower case, a curly apostrophe (’) as a plain one, every `{{placeholder}}` span
 * as a space (a slot's name is never a word of the text), then runs of letters and digits joined by inner apostrophes. An
 * underscore, a dash or any other punctuation separates words.
 */

const WORD = /[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu;
const PLACEHOLDER = /\{\{[^}]*\}\}/gu;

/** The text's words, as both editions of the echo guard find them (the server exports its words() for parity). */
export function words(text: string): string[] {
  return text.normalize('NFC').toLowerCase().replaceAll('\u2019', "'").replace(PLACEHOLDER, ' ').match(WORD) ?? [];
}

/** The text's word trigrams, each once ("a b c"); none under 3 words. */
export function trigrams(text: string): Set<string> {
  const found = words(text);
  return new Set(found.slice(2).map((word, index) => `${found[index] ?? ''} ${found[index + 1] ?? ''} ${word}`));
}

/**
 * The share of `text`'s trigrams that are also `source`'s, from 0 to 1. 0 when either has no trigrams (under 3 words,
 * or empty), so a short text never counts as an echo.
 */
export function echoRatio(text: string, source: string): number {
  const said = trigrams(text);
  const theirs = trigrams(source);
  if (said.size === 0 || theirs.size === 0) {
    return 0;
  }
  return [...said].filter((trigram) => theirs.has(trigram)).length / said.size;
}

/** Whether `text` echoes any of `sources`: `overlap` or more of its trigrams are that one source's, and at least one. */
export function echoes(text: string, sources: readonly string[], overlap: number): boolean {
  return sources.some((source) => {
    const ratio = echoRatio(text, source);
    return ratio > 0 && ratio >= overlap;
  });
}
