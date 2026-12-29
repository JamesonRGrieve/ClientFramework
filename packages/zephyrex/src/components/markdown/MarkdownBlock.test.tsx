// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MarkdownBlock, * as mod from './MarkdownBlock';

const CODE = '```\nhello\n```';
const FIRST_SHOWN_MS = 1_000;
const LATER_MS = 2_000;

const downloadName = (): string | null => screen.getByRole('button', { name: /^Download / }).getAttribute('aria-label');

describe('MarkdownBlock', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('module exports', () => {
    expect(mod).toBeDefined();
  });

  it('names code downloads after the message role and time', () => {
    render(<MarkdownBlock content={CODE} role='assistant' createdAt='2026-09-30 12:00:00.123' />);
    expect(downloadName()).toBe('Download assistant-2026-09-30-12-00-00.txt');
  });

  it('names code downloads after when the message was first shown when it has no time', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(FIRST_SHOWN_MS);
    const { rerender } = render(<MarkdownBlock content={CODE} role='user' />);
    expect(downloadName()).toBe(`Download user-${FIRST_SHOWN_MS}.txt`);

    now.mockReturnValue(LATER_MS);
    rerender(<MarkdownBlock content={CODE} role='user' />);
    expect(downloadName()).toBe(`Download user-${FIRST_SHOWN_MS}.txt`);
  });

  it('gives lists the space paragraphs have, so a heading after a list does not sit on it', () => {
    render(<MarkdownBlock content={'- one\n- two\n\n## Next section\n\n1. first\n2. second'} />);
    for (const list of screen.getAllByRole('list')) {
      expect(list).toHaveClass('my-4');
    }
    expect(screen.getByRole('heading', { name: 'Next section' })).toBeInTheDocument();
  });

  it('loads nothing from another host when told to: a remote image and a video stay links', () => {
    const { container } = render(
      <MarkdownBlock
        ownMediaOnly
        content={'![tracker](https://evil.example/pixel.png)\n\n[Watch](https://www.youtube.com/watch?v=dQw4w9WgXcQ)'}
      />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('iframe')).toBeNull();
    expect(screen.getByRole('link', { name: /tracker \(image on another site, not loaded\)/ })).toHaveAttribute(
      'href',
      'https://evil.example/pixel.png',
    );
    expect(screen.getByRole('link', { name: 'Watch' })).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    );
  });

  it('still shows the app’s own images when told to load nothing from another host', () => {
    const { container } = render(<MarkdownBlock ownMediaOnly content='![chart](/v1/artifact/a1/file)' />);
    expect(container.querySelector('img')).toHaveAttribute('alt', 'chart');
  });
});
