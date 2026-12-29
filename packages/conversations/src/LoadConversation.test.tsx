// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { useRouter } from 'next/navigation.js';
import { describe, expect, it, vi } from 'vitest';
import { conversationsFixture, SAVED_CONVERSATION } from './conversations.mocks';
import { LoadConversation } from './LoadConversation';
import { renderConversations } from './testing.mocks';

const FIELD = 'Load a saved conversation';
const asFile = (text: string, name = 'old.conversation.json'): File => new File([text], name, { type: 'application/json' });

describe('LoadConversation', () => {
  it('loads a saved conversation as a new one the user owns, each message under the name the file gives', async () => {
    const store = conversationsFixture();
    const push = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ ...vi.mocked(useRouter)(), push });
    const user = userEvent.setup();
    const view = renderConversations(<LoadConversation />, store);
    await user.upload(view.getByLabelText(FIELD), asFile(JSON.stringify(SAVED_CONVERSATION)));
    await user.click(view.getByRole('button', { name: 'Load' }));
    await vi.waitFor(() => {
      expect(push).toHaveBeenCalledWith('/conversations/conversation-1');
    });
    const loaded = store.messages.filter(({ conversation_id: id }) => id === 'conversation-1');
    expect(loaded.map(({ imported_author: author, content }) => [author, content])).toEqual([
      ['Ada Lovelace', 'Punch the cards.'],
      ['Helper', 'Done.'],
    ]);
    expect(loaded[1]?.parent_id).toBe(loaded[0]?.id);
  });

  it('refuses a file that is not a saved conversation, saying why beside the field', async () => {
    const user = userEvent.setup();
    const view = renderConversations(<LoadConversation />);
    await user.upload(view.getByLabelText(FIELD), asFile('{"format":"notes"}'));
    await user.click(view.getByRole('button', { name: 'Load' }));
    expect(await view.findByRole('alert')).toHaveTextContent('That file is not a saved conversation this app can load.');
    expect(view.getByLabelText(FIELD)).toHaveAttribute('aria-invalid', 'true');
  });

  it('asks for a file when none is chosen', async () => {
    const user = userEvent.setup();
    const view = renderConversations(<LoadConversation />);
    await user.click(view.getByRole('button', { name: 'Load' }));
    expect(await view.findByRole('alert')).toHaveTextContent('Choose a saved conversation first.');
    expect(view.getByLabelText(FIELD)).toHaveFocus();
  });
});
