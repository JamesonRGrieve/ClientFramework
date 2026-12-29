'use client';
// SPDX-License-Identifier: AGPL-3.0-or-later
import { type ReactNode, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import CodeBlock from './CodeBlock';
import MarkdownHeading from './Heading';
import MarkdownImage from './Image';
import MarkdownLink from './Link';
import textToMarkdown from './Preprocessor';
import log, { ERRORS_ONLY } from '@/lib/log';

export interface MarkdownBlockProps {
  content: string;
  role?: string;
  createdAt?: string;
  /**
   * Load nothing from another host: a remote image is shown as a link to it, and a YouTube link stays
   * a link. For pages anyone may open (a share link), where an image on a writer's own server would
   * tell them who read it and when.
   */
  ownMediaOnly?: boolean;
}

export default function MarkdownBlock({
  content,
  role,
  createdAt,
  ownMediaOnly = false,
}: MarkdownBlockProps): ReactNode {
  const renderMessage = (message: string): string => {
    return message
      ? message
          .replace(/\n/g, ' \n') // Add a space before each newline character
          .split('\n') // Split the message into lines.
          .map((line) => (line.trim() ? line : '\\')) // Replace empty lines (containing only \n)  with backslash.
          .join('\n') // Recombine the split lines with newlines.
          .replaceAll(/[^\\\n]\n\\\n/g, '\n\n') // Change the first slash following a line into a double linebreak.
          .replace(/[\n\\]+$/, '') // Remove any newlines or backslashes at the end of the message.
          .replace(/^[\n\\]+/, '')
      : ''; // Remove any newlines or backslashes at the beginning of the message.
  };

  // Names downloads after the message's time, or when it was first shown if it has none.
  const [shownAt] = useState(() => Date.now().toString());
  const fileName = useMemo(
    () => `${role ?? ''}-${(createdAt ?? shownAt).replace(/ /g, '-').replace(/:/g, '-').replace(/,/g, '').split('.')[0]}`,
    [role, createdAt, shownAt],
  );

  try {
    return (
      // Switch to https://github.com/ariabuckles/simple-markdown ?
      textToMarkdown(content.toString()).map((segment) =>
        segment.type === undefined ? (
          <div key={segment.content} className='react-markdown'>
            <ReactMarkdown
              remarkPlugins={[[remarkGfm]]}
              // disallowedElements={['code']}
              components={{
                h1({ children }) {
                  return <MarkdownHeading tag='h1'>{children}</MarkdownHeading>;
                },
                h2({ children }) {
                  return <MarkdownHeading tag='h2'>{children}</MarkdownHeading>;
                },
                h3({ children }) {
                  return <MarkdownHeading tag='h3'>{children}</MarkdownHeading>;
                },
                h4({ children }) {
                  return <MarkdownHeading tag='h4'>{children}</MarkdownHeading>;
                },
                h5({ children }) {
                  return <MarkdownHeading tag='h5'>{children}</MarkdownHeading>;
                },
                h6({ children }) {
                  return <MarkdownHeading tag='h6'>{children}</MarkdownHeading>;
                },
                p({ children }) {
                  return <p className='my-4'>{children}</p>;
                },
                a({ children, ...props }) {
                  return (
                    <MarkdownLink {...props} embed={!ownMediaOnly}>
                      {children}
                    </MarkdownLink>
                  );
                },
                // Lists keep a paragraph's space above and below, so a heading after one doesn't sit on it.
                ul({ children }) {
                  return <ul className='my-4 p-0 ml-6 list-disc list-outside'>{children}</ul>;
                },
                ol({ children }) {
                  return <ol className='my-4 p-0 ml-8 list-decimal list-outside'>{children}</ol>;
                },
                li({ children }) {
                  return <li className='my-1'>{children}</li>;
                },
                // A document's table is read, not worked: a plain table, scrolling sideways on a phone.
                table({ children }) {
                  return (
                    <div className='my-4 w-full overflow-x-auto'>
                      <table className='w-full border-collapse text-sm'>{children}</table>
                    </div>
                  );
                },
                th({ children }) {
                  return <th className='border-b px-3 py-2 text-left font-semibold'>{children}</th>;
                },
                td({ children }) {
                  return <td className='border-b px-3 py-2 align-top'>{children}</td>;
                },
                code({ children }) {
                  return (
                    <span className='inline p-1 mx-1 font-mono rounded-lg text-muted-foreground bg-muted'>{children}</span>
                  );
                },
                img({ src, alt }) {
                  return (
                    <MarkdownImage
                      ownOnly={ownMediaOnly}
                      {...(typeof src === 'string' ? { src } : {})}
                      {...(typeof alt === 'string' ? { alt } : {})}
                    />
                  );
                },
              }}
            >
              {renderMessage(segment.content)}
            </ReactMarkdown>
          </div>
        ) : (
          <CodeBlock key={segment.content} inline={segment.type === 'code'} fileName={fileName}>
            {segment.content}
          </CodeBlock>
        ),
      )
    );
  } catch (e) {
    log(['Markdown could not be rendered', e], ERRORS_ONLY);
    return renderMessage(content).toString();
  }
}
