// SPDX-License-Identifier: AGPL-3.0-or-later
export type MarkdownBlockProps = {
  children: string;
};
type BlockType = 'codeblock' | 'code' | undefined;
type Segment = {
  type?: BlockType;
  content: string;
};
type SplitRule = (content: string) => string[];

function reprocess(processed: Segment[], rule: SplitRule, type: BlockType): Segment[] {
  return processed.flatMap((value) => {
    if (value.type === undefined) {
      // A block left open (an odd number of fences) runs to the end of the text, as if closed there:
      // its last section already falls on an odd index, so it is the block's content.
      const result: Segment[] = rule(value.content).map((content, index) => ({
        type: index % 2 === 1 ? type : undefined,
        content,
      }));
      return result.filter((segment) => segment.content !== '');
    }
    return [value];
  });
}
/**
 * `text` split at each `delimiter` not escaped with a backslash; an escaped one stays in its section,
 * backslash included. Read left to right, so `\` before the delimiter always escapes the delimiter that
 * starts right after it. No placeholder character stands in for an escape, so any text survives as it
 * was (a placeholder of '´' used to turn every literal '´' into an escaped fence).
 */
function splitUnEscaped(text: string, delimiter: string): string[] {
  const escaped = `\\${delimiter}`;
  const sections: string[] = [];
  let section = '';
  let i = 0;
  while (i < text.length) {
    if (text.startsWith(escaped, i)) {
      section += escaped;
      i += escaped.length;
    } else if (text.startsWith(delimiter, i)) {
      sections.push(section);
      section = '';
      i += delimiter.length;
    } else {
      section += text.charAt(i);
      i += 1;
    }
  }
  sections.push(section);
  return sections;
}
export default function textToMarkdown(text: string): Segment[] {
  // Only fenced code blocks split the text; inline code stays in its paragraph.
  return reprocess([{ content: text }], (content: string) => splitUnEscaped(content, '```'), 'codeblock');
}
