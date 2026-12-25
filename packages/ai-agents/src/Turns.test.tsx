// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type * as NextNavigation from 'next/navigation.js';
import { useSearchParams } from 'next/navigation.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nth } from 'zephyrex/testing';
import { AGENT_ID, agentsFixture } from './agents.mocks';
import { renderAgents } from './testing.mocks';
import { Turns } from './Turns';

const WHAT_IT_DID = 'What it did';

// The root test setup mocks next/navigation; the real read-only params class is what the page gets.
const { ReadonlyURLSearchParams } = await vi.importActual<typeof NextNavigation>('next/navigation.js');

/** The page's address carries `query`. */
const openedWith = (query: Record<string, string>): void => {
  vi.mocked(useSearchParams).mockReturnValue(new ReadonlyURLSearchParams(new URLSearchParams(query)));
};

describe('Turns', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    openedWith({});
  });

  it('lists the turns newest first, with how each ended and what it was asked', async () => {
    const view = renderAgents(<Turns agentId={AGENT_ID} />);
    const items = within(await view.findByRole('list', { name: 'Turns' })).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Failed: No model answeredWhat it did',
      expect.stringMatching(/^Done · .+What it didWrite the weekly summary\.$/),
    ]);
  });

  it('opens a turn onto what it did, nested, and closes it again', async () => {
    const user = userEvent.setup();
    const view = renderAgents(<Turns agentId={AGENT_ID} />);
    await view.findByRole('list', { name: 'Turns' });
    await user.click(nth(view.getAllByRole('button', { name: WHAT_IT_DID }), 1));
    expect(await view.findByRole('list', { name: WHAT_IT_DID })).toHaveTextContent(
      'Searched the web · Doneengine newsRead a page · Warning',
    );
    await user.click(view.getByRole('button', { name: 'Hide' }));
    expect(view.queryByRole('list', { name: WHAT_IT_DID })).not.toBeInTheDocument();
  });

  it('says when a turn recorded nothing', async () => {
    const user = userEvent.setup();
    const view = renderAgents(<Turns agentId={AGENT_ID} />);
    await view.findByRole('list', { name: 'Turns' });
    await user.click(nth(view.getAllByRole('button', { name: WHAT_IT_DID }), 0));
    expect(await view.findByText('It did nothing it recorded.')).toBeInTheDocument();
  });

  it('gives each activity the id a link finds it by', async () => {
    const user = userEvent.setup();
    const view = renderAgents(<Turns agentId={AGENT_ID} />);
    await view.findByRole('list', { name: 'Turns' });
    await user.click(nth(view.getAllByRole('button', { name: WHAT_IT_DID }), 1));
    const tree = await view.findByRole('list', { name: WHAT_IT_DID });
    expect(tree.querySelector('#activity-act-search')).toHaveTextContent(/^Searched the web/);
    expect(tree.querySelector('#activity-act-page')).toHaveTextContent(/^Read a page/);
  });

  it('opens the turn of a linked activity, nested under its parent, and scrolls to it', async () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
    openedWith({ activity: 'act-page' });
    const view = renderAgents(<Turns agentId={AGENT_ID} />);
    const tree = await view.findByRole('list', { name: WHAT_IT_DID });
    const linked = tree.querySelector('#activity-act-page');
    expect(linked).toHaveAttribute('aria-current', 'location');
    expect(linked?.parentElement?.closest('li')).toHaveAttribute('id', 'activity-act-search');
    expect(linked).toHaveFocus();
    expect(scrolled.mock.contexts).toContain(linked);
    scrolled.mockRestore();
  });

  it('says when a linked activity is not the agent’s', async () => {
    openedWith({ activity: 'gone' });
    const view = renderAgents(<Turns agentId={AGENT_ID} />);
    expect(
      await view.findByText('The linked activity is not one of this agent’s. It may have been deleted.'),
    ).toBeInTheDocument();
    expect(view.queryByRole('list', { name: WHAT_IT_DID })).not.toBeInTheDocument();
  });

  it('says when the agent has not taken a turn', async () => {
    const view = renderAgents(<Turns agentId={AGENT_ID} />, { ...agentsFixture(), turns: [] });
    expect(await view.findByText('It has not taken a turn yet.')).toBeInTheDocument();
  });
});
