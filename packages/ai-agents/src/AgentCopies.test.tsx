// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { AgentCopyFunctions, ImportAgent } from './AgentCopies';
import { AGENT_ID, agentsFixture } from './agents.mocks';
import { renderAgents } from './testing.mocks';

const LOAD = 'Load an agent from a file';
const TOOLS = 'Tools it doesn’t have';
const WARNING = 'Before you grant it any tools';

/** A file as an export of Scribe writes it. */
const SCRIBE_FILE = JSON.stringify({
  format: 'zephyrex.agent',
  version: 1,
  agent: { name: 'Scribe', keeps_tags: false, rotation: 'Fast models' },
  context_prompts: [],
  context_prompts_left_out: 0,
  tools: [{ extension: 'ext-web', name: 'web_search' }],
});

const asFile = (text: string): File => new File([text], 'scribe.agent.json', { type: 'application/json' });

/** A Blob's text, read as the browser reads a file (jsdom's Blob has no text()). */
const readText = async (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener('load', () => resolve(typeof reader.result === 'string' ? reader.result : ''));
    reader.addEventListener('error', () => reject(reader.error ?? new Error('The file could not be read.')));
    reader.readAsText(blob);
  });

/** What the saved file is checked for. */
const SavedFileSchema = z.object({ format: z.string(), agent: z.object({ name: z.string() }) });

describe('AgentCopyFunctions', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('clones the agent, links the copy and lists what it lacks, as plain text', async () => {
    const store = agentsFixture();
    const user = userEvent.setup();
    const view = renderAgents(<AgentCopyFunctions agentId={AGENT_ID} />, store);
    await user.click(await view.findByRole('button', { name: 'Clone it' }));
    expect(await view.findByRole('link', { name: 'Scribe (copy)' })).toHaveAttribute('href', '/agents/copy-1');
    expect(within(view.getByRole('list', { name: TOOLS })).getByRole('listitem')).toHaveTextContent('send_email (email)');
    expect(view.getByText('Never copied: memories, triggers, conversations.')).toBeInTheDocument();
    // A clone's prompts are the user's own to read: no warning.
    expect(view.queryByText(WARNING)).toBeNull();
    expect(store.agents.some(({ name }) => name === 'Scribe (copy)')).toBe(true);
  });

  it('saves the agent as the file the server writes, named after it', async () => {
    const user = userEvent.setup();
    const made: Blob[] = [];
    // jsdom has no object URLs; these stand in for the browser's.
    Object.assign(URL, {
      createObjectURL: (blob: Blob): string => {
        made.push(blob);
        return 'blob:agent';
      },
      revokeObjectURL: vi.fn(),
    });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const view = renderAgents(<AgentCopyFunctions agentId={AGENT_ID} />);
    await user.click(await view.findByRole('button', { name: 'Save as a file' }));
    await vi.waitFor(() => {
      expect(click).toHaveBeenCalledOnce();
    });
    expect(click.mock.contexts[0]).toHaveProperty('download', 'Scribe.agent.json');
    expect(made).toHaveLength(1);
    const saved = SavedFileSchema.parse(JSON.parse(await readText(made[0] ?? new Blob())));
    expect(saved).toEqual({ format: 'zephyrex.agent', agent: { name: 'Scribe' } });
  });
});

describe('ImportAgent', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads a file into a new agent of the user’s, lists its tools as text and warns before granting them', async () => {
    const store = agentsFixture();
    const user = userEvent.setup();
    const view = renderAgents(<ImportAgent />, store);
    await user.upload(view.getByLabelText(LOAD), asFile(SCRIBE_FILE));
    expect(await view.findByRole('link', { name: 'Scribe' })).toHaveAttribute('href', '/agents/copy-1');
    expect(view.getByText('Its file names these tools. It has none of them until you grant them:')).toBeInTheDocument();
    expect(within(view.getByRole('list', { name: TOOLS })).getByRole('listitem')).toHaveTextContent('web_search (ext-web)');
    expect(view.getByText('It has no rotation yet: choose one for it to think with.')).toBeInTheDocument();
    expect(view.getByText(WARNING)).toBeInTheDocument();
    expect(store.agents).toHaveLength(agentsFixture().agents.length + 1);
  });

  it('says a file that is not an agent’s, and makes nothing', async () => {
    const store = agentsFixture();
    const user = userEvent.setup();
    const view = renderAgents(<ImportAgent />, store);
    await user.upload(view.getByLabelText(LOAD), asFile('not json'));
    expect(await view.findByRole('alert')).toHaveTextContent('That file is not an agent’s file: it is not JSON.');
    await user.upload(view.getByLabelText(LOAD), asFile(JSON.stringify({ format: 'other' })));
    expect(await view.findByText('That file can’t be loaded: Not an agent’s file')).toBeInTheDocument();
    expect(store.agents).toHaveLength(agentsFixture().agents.length);
  });
});
