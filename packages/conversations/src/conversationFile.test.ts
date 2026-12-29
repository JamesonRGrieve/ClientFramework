// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { conversationFileName, readConversationFile } from './conversationFile';
import { SAVED_CONVERSATION as SAVED } from './conversations.mocks';

describe('readConversationFile', () => {
  it('reads a saved conversation', () => {
    expect(readConversationFile(JSON.stringify(SAVED))).toEqual(SAVED);
  });

  it('says why a file can’t be loaded: not JSON, or not a conversation file', () => {
    expect(readConversationFile('not json')).toBe('That file is not a saved conversation: it is not JSON.');
    expect(readConversationFile(JSON.stringify({ ...SAVED, version: 2 }))).toBe(
      'That file is not a saved conversation this app can load.',
    );
    expect(readConversationFile('{"format":"something.else"}')).toBe(
      'That file is not a saved conversation this app can load.',
    );
  });
});

describe('conversationFileName', () => {
  it('names the file after the title', () => {
    expect(conversationFileName('Engine plans: v2!')).toBe('engine-plans-v2.conversation.json');
    expect(conversationFileName('')).toBe('conversation.conversation.json');
  });
});
