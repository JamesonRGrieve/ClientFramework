// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as NextNavigation from 'next/navigation.js';
import { useRouter, useSearchParams } from 'next/navigation.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { shownTime } from 'zephyrex';
import { conversationsFixture, ME } from './conversations.mocks';
import { Messages, quoted } from './Messages';
import { renderConversations } from './testing.mocks';

const MESSAGES = 'Messages';
const ADA_SAYS = 'The cards are punched.';
/** The viewer's own message. */
const I_SAY = 'Then we run it.';
/** The attribute that marks the message a link points at. */
const LINKED = ['aria-current', 'location'] as const;

// The root test setup mocks next/navigation; the real read-only params class is what the page gets.
const { ReadonlyURLSearchParams } = await vi.importActual<typeof NextNavigation>('next/navigation.js');

/** The page's address carries `query`. */
const openedWith = (query: Record<string, string>): void => {
  vi.mocked(useSearchParams).mockReturnValue(new ReadonlyURLSearchParams(new URLSearchParams(query)));
};
/** The message from someone outside the user's teams. */
const STRANGERS = 'Count me in.';

/** The message item whose text is `content`. */
const itemWith = async (view: ReturnType<typeof renderConversations>, content: string): Promise<HTMLElement> => {
  const list = await view.findByRole('list', { name: MESSAGES });
  const item = within(list).getByText(content).closest('li');
  if (item === null) {
    throw new Error(`No message "${content}"`);
  }
  return item;
};

describe('quoted', () => {
  it('quotes a short message whole and the start of a long one', () => {
    expect(quoted('Short.')).toBe('Short.');
    expect(quoted(`${'a'.repeat(79)} more words`)).toBe(`${'a'.repeat(79)}…`);
  });
});

describe('Messages', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    openedWith({});
  });

  it('gives each message the id a link finds it by, and a link to copy', async () => {
    const user = userEvent.setup();
    // After setup, which installs a clipboard of its own.
    const writeText = vi.fn(async () => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const view = renderConversations(<Messages conversationId='plans' viewerId={ME.id} ownerView />);
    const ada = await itemWith(view, ADA_SAYS);
    expect(ada).toHaveAttribute('id', 'message-m1');
    await user.click(within(ada).getByRole('button', { name: 'Copy link' }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/conversations/plans?message=m1`);
  });

  it('scrolls to the linked message, marks it and gives it focus', async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    openedWith({ message: 'm3' });
    const view = renderConversations(<Messages conversationId='plans' viewerId={ME.id} ownerView />);
    const linked = await itemWith(view, 'Summary: the engine runs tomorrow.');
    expect(linked).toHaveAttribute(...LINKED);
    expect(await itemWith(view, I_SAY)).not.toHaveAttribute(LINKED[0]);
    expect(linked).toHaveFocus();
    expect(scrolled.mock.contexts).toContain(linked);
    scrolled.mockRestore();
  });

  it('says when the linked message is not in the conversation', async () => {
    openedWith({ message: 'gone' });
    const view = renderConversations(<Messages conversationId='plans' viewerId={ME.id} ownerView />);
    expect(
      await view.findByText('The linked message is not in this conversation. It may have been deleted.'),
    ).toBeInTheDocument();
  });

  it('keeps only the message when a link names a message and an activity', async () => {
    // One router for every render, as Next gives a page.
    const replace = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ ...vi.mocked(useRouter)(), replace });
    openedWith({ message: 'm1', activity: 'act-1', tab: 'files' });
    const view = renderConversations(<Messages conversationId='plans' viewerId={ME.id} ownerView />);
    expect(await itemWith(view, ADA_SAYS)).toHaveAttribute(...LINKED);
    expect(replace).toHaveBeenCalledWith('/?message=m1&tab=files');
  });

  it('shows the messages oldest first with their authors, replies and the agent', async () => {
    const view = renderConversations(<Messages conversationId='plans' viewerId={ME.id} ownerView />);
    const list = await view.findByRole('list', { name: MESSAGES });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.querySelector('.font-medium')?.textContent)).toEqual([
      'Ada Lovelace',
      'Grace',
      'Agent',
      'Someone outside your teams',
    ]);
    expect(within(items[1] ?? list).getByText('Replying to Ada Lovelace: The cards are punched.')).toBeInTheDocument();
  });

  it('offers editing only on the viewer’s own messages, and deleting on any to the owner', async () => {
    const view = renderConversations(<Messages conversationId='plans' viewerId={ME.id} ownerView />);
    const ada = await itemWith(view, ADA_SAYS);
    expect(within(ada).queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(within(ada).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    const mine = await itemWith(view, I_SAY);
    expect(within(mine).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
  });

  it('offers a participant who isn’t the owner no delete on others’ messages', async () => {
    const view = renderConversations(<Messages conversationId='dm-charles' viewerId={ME.id} ownerView={false} />);
    const theirs = await itemWith(view, 'Lunch?');
    expect(within(theirs).queryByRole('button', { name: 'Delete' })).toBeNull();
  });

  it('shows a message formatted, not as the marks that format it', async () => {
    const user = userEvent.setup();
    const view = renderConversations(<Messages conversationId='plans' viewerId={ME.id} ownerView />);
    // userEvent reads `[` and `{` as keys, so the text is pasted.
    await user.click(await view.findByLabelText('Message'));
    await user.paste('**Ready** now\n\n- oil\n- coal');
    await user.click(view.getByRole('button', { name: 'Send' }));
    const strong = await view.findByText('Ready');
    expect(strong.tagName).toBe('STRONG');
    const item = strong.closest('li[id^="message-"]');
    expect(item).not.toBeNull();
    expect(
      within(item as HTMLElement)
        .getAllByRole('listitem')
        .map(({ textContent }) => textContent),
    ).toEqual(['oil', 'coal']);
    expect(view.queryByText(/\*\*Ready\*\*/)).toBeNull();
  });

  it('shows a loaded message under the name the file gives, marked imported, and never as the loader’s own', async () => {
    const store = conversationsFixture();
    store.messages.push({
      id: 'm-imported',
      conversation_id: 'plans',
      parent_id: null,
      content: 'From the old app.',
      // The loader: the file's author is only a claim, so this must not make the message theirs.
      user_id: ME.id,
      imported_author: 'Ada Lovelace',
      written_at: '2025-02-01T09:05:00',
      edited_at: null,
      created_at: '2026-12-29T10:00:00',
      updated_at: null,
    });
    const view = renderConversations(<Messages conversationId='plans' viewerId={ME.id} ownerView />, store);
    const item = await itemWith(view, 'From the old app.');
    expect(within(item).getByText('Ada Lovelace (imported)')).toBeInTheDocument();
    expect(within(item).queryByText(/Grace/)).toBeNull();
    expect(within(item).queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(within(item).getByText(shownTime('2025-02-01T09:05:00'), { exact: false })).toBeInTheDocument();
  });

  it('sends a message, and a reply to the one chosen', async () => {
    const store = conversationsFixture();
    const user = userEvent.setup();
    const view = renderConversations(<Messages conversationId='plans' viewerId={ME.id} ownerView />, store);
    await user.type(await view.findByLabelText('Message'), 'Tomorrow at nine.');
    await user.click(view.getByRole('button', { name: 'Send' }));
    expect(await view.findByText('Tomorrow at nine.')).toBeInTheDocument();
    await user.click(within(await itemWith(view, STRANGERS)).getByRole('button', { name: 'Reply' }));
    await user.type(view.getByLabelText('Reply'), 'Welcome.');
    await user.click(view.getByRole('button', { name: 'Send' }));
    await vi.waitFor(() => {
      expect(store.messages.at(-1)).toMatchObject({ content: 'Welcome.', parent_id: 'm4', user_id: ME.id });
    });
    expect(view.getByLabelText('Message')).toHaveValue('');
  });

  it('edits the viewer’s message, and keeps their text beside the message as it is now when it changed first', async () => {
    const store = conversationsFixture();
    const user = userEvent.setup();
    const view = renderConversations(<Messages conversationId='plans' viewerId={ME.id} ownerView />, store);
    await user.click(within(await itemWith(view, I_SAY)).getByRole('button', { name: 'Edit' }));
    store.messages = store.messages.map((row) =>
      row.id === 'm2' ? { ...row, content: 'Then we run it, twice.', updated_at: '2026-10-02T08:00:00.000001' } : row,
    );
    const editor = view.getByLabelText('Edit message');
    await user.clear(editor);
    await user.type(editor, 'Then we run it at nine.');
    await user.click(view.getByRole('button', { name: 'Save' }));
    expect(await view.findByRole('radio', { name: 'Current: Then we run it, twice.' })).not.toBeChecked();
    expect(store.messages.find(({ id }) => id === 'm2')?.content).toBe('Then we run it, twice.');
  });

  it('deletes a message', async () => {
    const store = conversationsFixture();
    const user = userEvent.setup();
    const view = renderConversations(<Messages conversationId='plans' viewerId={ME.id} ownerView />, store);
    await user.click(within(await itemWith(view, STRANGERS)).getByRole('button', { name: 'Delete' }));
    await vi.waitFor(() => {
      expect(view.queryByText(STRANGERS)).toBeNull();
    });
    expect(store.messages.some(({ id }) => id === 'm4')).toBe(false);
  });

  it('says so when there are no messages', async () => {
    const store = conversationsFixture();
    store.messages = [];
    const view = renderConversations(<Messages conversationId='plans' viewerId={ME.id} ownerView />, store);
    expect(await view.findByText('No messages yet.')).toBeInTheDocument();
  });
});
