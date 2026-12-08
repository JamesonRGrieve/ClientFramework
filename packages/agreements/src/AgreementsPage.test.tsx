// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UNDO_MS } from 'zephyrex/hooks/useToast';
import { ALEX_ID, agreementsFixture, emptyAgreementsStore, HOUSE_KINDS, ME_ID, SAM_ID } from './agreements.mocks';
import { AgreementsPage, listed } from './AgreementsPage';
import { nth, renderAgreements } from './testing.mocks';

const PEOPLE = [
  { userId: ALEX_ID, name: 'Alex' },
  { userId: SAM_ID, name: 'Sam' },
];
const DATE_AND_PEOPLE = 'Date and people';

describe('listed', () => {
  it('joins names the way a sentence does', () => {
    expect(listed([])).toBe('');
    expect(listed(['Alex'])).toBe('Alex');
    expect(listed(['Alex', 'Sam'])).toBe('Alex and Sam');
    expect(listed(['Alex', 'Sam', 'Jordan'])).toBe('Alex, Sam and Jordan');
  });
});

describe('AgreementsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows where each agreement stands, its terms by kind, and who wrote them', async () => {
    const view = renderAgreements(createElement(AgreementsPage, { people: PEOPLE, kinds: HOUSE_KINDS }));
    expect(await view.findByRole('status', { name: 'Where Us stands' })).toHaveTextContent(
      'Everyone has confirmed this version.',
    );
    expect(view.getByRole('status', { name: 'Where Household stands' })).toHaveTextContent('Waiting for Sam to confirm.');
    expect(view.getByRole('status', { name: 'Where Household stands' })).toHaveTextContent('Time to revisit it');
    const rules = view.getByRole('region', { name: 'Us: House rules' });
    expect(rules).toHaveTextContent('Quiet after ten on weeknights');
    expect(rules).toHaveTextContent('Written by Alex');
    expect(view.getByRole('region', { name: 'Us: Terms' })).toHaveTextContent('We split the bills evenly');
  });

  it('starts an agreement with the people chosen', async () => {
    const store = emptyAgreementsStore();
    const user = userEvent.setup();
    const view = renderAgreements(createElement(AgreementsPage, { people: PEOPLE, kinds: HOUSE_KINDS }), store);
    await user.type(await view.findByLabelText('What to call it'), 'Us');
    await user.click(view.getByLabelText('Alex'));
    await user.click(view.getByRole('button', { name: 'Start the agreement' }));
    expect(await view.findByRole('heading', { name: 'Us', level: 2 })).toBeInTheDocument();
    expect(store.agreements[0]?.parties.map((p) => p.user_id)).toEqual(['user-me', ALEX_ID]);
    // With one agreement made, the start form moves behind a button that opens it in a dialog.
    expect(view.queryByLabelText('What to call it')).toBeNull();
    expect(view.getByRole('button', { name: 'Start an agreement' })).toBeInTheDocument();
  });

  it('asks everyone to confirm again after a term changes', async () => {
    const store = agreementsFixture();
    const user = userEvent.setup();
    const view = renderAgreements(createElement(AgreementsPage, { people: PEOPLE, kinds: HOUSE_KINDS }), store);
    const add = await view.findByRole('form', { name: 'Add to Us' });
    await user.type(within(add).getByLabelText('New term'), 'Bins out on Thursdays');
    await user.click(within(add).getByRole('button', { name: 'Add' }));
    const status = view.getByRole('status', { name: 'Where Us stands' });
    await vi.waitFor(() => {
      expect(status).toHaveTextContent('Waiting for You and Alex to confirm.');
    });
    await user.click(nth(view.getAllByRole('button', { name: 'Confirm this version' }), 0));
    await vi.waitFor(() => {
      expect(status).toHaveTextContent('Waiting for Alex to confirm.');
    });
  });

  it('adds a term on Enter, and keeps Shift+Enter for a new line', async () => {
    const store = agreementsFixture();
    const user = userEvent.setup();
    const view = renderAgreements(createElement(AgreementsPage, { people: PEOPLE, kinds: HOUSE_KINDS }), store);
    const add = await view.findByRole('form', { name: 'Add to Us' });
    const box = within(add).getByLabelText('New term');
    await user.type(box, 'Bins out{Shift>}{Enter}{/Shift}on Thursdays{Enter}');
    await vi.waitFor(() => {
      expect(nth(store.agreements, 0).terms.map((t) => t.text)).toContain('Bins out\non Thursdays');
    });
    expect(box).toHaveValue('');
  });

  it('rewords a term in place', async () => {
    const store = agreementsFixture();
    const user = userEvent.setup();
    const view = renderAgreements(createElement(AgreementsPage, { people: PEOPLE, kinds: HOUSE_KINDS }), store);
    await user.click(await view.findByRole('button', { name: 'Change “Quiet after ten on weeknights”' }));
    const form = view.getByRole('form', { name: 'Change “Quiet after ten on weeknights”' });
    const wording = within(form).getByLabelText('Wording');
    await user.clear(wording);
    await user.type(wording, 'Quiet after eleven on weeknights');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    expect(await view.findByText('Quiet after eleven on weeknights')).toBeInTheDocument();
  });

  it('lets the owner add someone, and anyone else leave', async () => {
    const store = agreementsFixture();
    const user = userEvent.setup();
    const view = renderAgreements(createElement(AgreementsPage, { people: PEOPLE, kinds: HOUSE_KINDS }), store);
    const toggles = await view.findAllByRole('button', { name: DATE_AND_PEOPLE });
    await user.click(nth(toggles, 1));
    await user.click(view.getByRole('button', { name: 'Add Sam' }));
    await vi.waitFor(() => {
      expect(store.agreements[0]?.parties.map((p) => p.user_id)).toContain(SAM_ID);
    });
    await user.click(nth(toggles, 0));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await user.click(view.getByRole('button', { name: 'Leave it' }));
    expect(view.queryByRole('heading', { name: 'Household' })).not.toBeInTheDocument();
    vi.advanceTimersByTime(UNDO_MS);
    vi.useRealTimers();
    await vi.waitFor(() => {
      expect(
        store.agreements.find((agreement) => agreement.title === 'Household')?.parties.map((p) => p.user_id),
      ).not.toContain(ME_ID);
    });
  });

  it('says so when the person added can no longer be seen, and adds nobody', async () => {
    const store = agreementsFixture();
    // Sam left the team after the page loaded: the server answers 404, as if Sam had no account.
    store.unseen = [SAM_ID];
    const user = userEvent.setup();
    const view = renderAgreements(createElement(AgreementsPage, { people: PEOPLE, kinds: HOUSE_KINDS }), store);
    await user.click(nth(await view.findAllByRole('button', { name: DATE_AND_PEOPLE }), 1));
    await user.click(view.getByRole('button', { name: 'Add Sam' }));
    expect(await view.findByText('User not found')).toBeInTheDocument();
    expect(store.agreements[0]?.parties.map((p) => p.user_id)).not.toContain(SAM_ID);
  });

  it('deletes an agreement for everyone, with a moment to take it back', async () => {
    const store = agreementsFixture();
    const user = userEvent.setup();
    const view = renderAgreements(createElement(AgreementsPage, { people: PEOPLE, kinds: HOUSE_KINDS }), store);
    const toggles = await view.findAllByRole('button', { name: DATE_AND_PEOPLE });
    await user.click(nth(toggles, 1));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await user.click(view.getByRole('button', { name: 'Delete it for everyone' }));
    expect(view.queryByRole('heading', { name: 'Us' })).not.toBeInTheDocument();
    expect(store.agreements).toHaveLength(2);
    vi.advanceTimersByTime(UNDO_MS);
    vi.useRealTimers();
    await vi.waitFor(() => {
      expect(store.agreements.map((agreement) => agreement.title)).toEqual(['Household']);
    });
  });

  it('says what the app asks it to, with only the default kind when it names none', async () => {
    const view = renderAgreements(createElement(AgreementsPage, { people: PEOPLE, intro: 'House rules, agreed.' }));
    expect(await view.findByText('House rules, agreed.')).toBeInTheDocument();
    const us = await view.findByRole('region', { name: 'Us: Terms' });
    expect(us).toHaveTextContent('Quiet after ten on weeknights');
    expect(view.queryByRole('region', { name: 'Us: House rules' })).not.toBeInTheDocument();
  });

  it('wraps the start form, to offer a plan instead', async () => {
    const view = renderAgreements(
      createElement(AgreementsPage, { people: PEOPLE, wrapStart: () => 'Upgrade to start one' }),
      emptyAgreementsStore(),
    );
    expect(await view.findByText('Upgrade to start one')).toBeInTheDocument();
    expect(view.queryByRole('button', { name: 'Start the agreement' })).not.toBeInTheDocument();
    expect(await view.findByText('Start your first agreement')).toBeInTheDocument();
  });
});
