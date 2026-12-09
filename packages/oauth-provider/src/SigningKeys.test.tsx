// SPDX-License-Identifier: AGPL-3.0-or-later
import { within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clientsFixture, ROTATED_KIDS } from './clients.mocks';
import { SigningKeys } from './SigningKeys';
import { renderClients } from './testing.mocks';

const ROTATE = { name: 'Rotate signing keys' };

describe('SigningKeys', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rotates the keys for the operator once confirmed, and lists the published keys', async () => {
    const store = { ...clientsFixture(), root: true };
    const user = userEvent.setup();
    const view = renderClients(<SigningKeys />, store);
    await user.click(view.getByRole('button', ROTATE));
    await user.click(view.getByRole('button', { name: 'Not now' }));
    await user.click(view.getByRole('button', ROTATE));
    await user.click(view.getByRole('button', { name: 'Rotate the keys' }));
    const keys = await view.findByRole('list', { name: 'Signing keys' });
    expect(
      within(keys)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(ROTATED_KIDS);
  });

  it('says plainly when the server refuses anyone but the operator', async () => {
    const user = userEvent.setup();
    const view = renderClients(<SigningKeys />);
    await user.click(view.getByRole('button', ROTATE));
    await user.click(view.getByRole('button', { name: 'Rotate the keys' }));
    expect(await view.findByRole('alert')).toHaveTextContent('Only the operator rotates the signing keys.');
  });
});
