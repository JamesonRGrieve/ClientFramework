// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { shownTime } from 'zephyrex';
import { ConversationPage } from './ConversationPage';
import { readConversationFile } from './conversationFile';
import type { Message } from './conversationsApi';
import { renderConversations } from './testing.mocks';
import { transcriptFileName, transcriptOf } from './transcript';

const AT = '2026-10-01T08:00:00';
const said = (id: string, content: string, extra: Partial<Message> = {}): Message => ({
  id,
  conversation_id: 'plans',
  parent_id: null,
  content,
  user_id: null,
  edited_at: null,
  created_at: AT,
  updated_at: null,
  ...extra,
});

describe('transcriptOf', () => {
  it('writes the title, then each message under who wrote it and when, oldest first', () => {
    const text = transcriptOf('Engine plans', [said('a', 'First.'), said('b', '**Second**', { edited_at: AT })]);
    expect(text).toBe(
      `# Engine plans\n\n**Agent** · ${shownTime(AT)}\n\nFirst.\n\n---\n\n**Agent** · ${shownTime(AT)} (edited)\n\n**Second**\n`,
    );
  });
});

describe('transcriptFileName', () => {
  it('names the file after the title, in lower case with dashes', () => {
    expect(transcriptFileName('Engine plans: v2!')).toBe('engine-plans-v2.md');
    expect(transcriptFileName('!!!')).toBe('conversation.md');
  });
});

/** Downloads the page starts, caught instead of saved: each file's contents and each link clicked. */
function catchDownloads(): { created: Blob[]; click: MockInstance<() => void> } {
  const created: Blob[] = [];
  // jsdom has no object URLs; these stand in, and go again after the test.
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: (blob: Blob): string => {
      created.push(blob);
      return 'blob:transcript';
    },
  });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: (): void => undefined });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  return { created, click };
}

describe('TranscriptActions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Reflect.deleteProperty(URL, 'createObjectURL');
    Reflect.deleteProperty(URL, 'revokeObjectURL');
  });

  it('copies the whole conversation, and downloads it as a Markdown file', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const { created, click } = catchDownloads();
    const view = renderConversations(<ConversationPage params={{ conversationId: 'plans' }} />);

    await user.click(await view.findByRole('button', { name: 'Copy conversation' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/^# Engine plans\n\n\*\*/));

    await user.click(view.getByRole('button', { name: 'Download' }));
    expect(click).toHaveBeenCalledTimes(1);
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe('engine-plans.md');
    expect(created[0]?.type).toBe('text/markdown;charset=utf-8');
    expect(await created[0]?.text()).toMatch(/^# Engine plans\n/);
  });

  it('saves the conversation as a file to load again', async () => {
    const user = userEvent.setup();
    const { created, click } = catchDownloads();
    const view = renderConversations(<ConversationPage params={{ conversationId: 'plans' }} />);
    await user.click(await view.findByRole('button', { name: 'Save as file' }));
    await vi.waitFor(() => {
      expect(click).toHaveBeenCalledTimes(1);
    });
    const link = click.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe('engine-plans.conversation.json');
    expect(created[0]?.type).toBe('application/json');
    const saved = readConversationFile(await (created.at(0) ?? new Blob()).text());
    expect(typeof saved === 'string' ? saved : saved.conversation.name).toBe('Engine plans');
  });
});
