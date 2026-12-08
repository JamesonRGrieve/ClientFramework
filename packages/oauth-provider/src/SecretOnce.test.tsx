// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SecretOnce } from './SecretOnce';

describe('SecretOnce', () => {
  it('shows the client id and the secret, copies the secret, and closes on Done', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    const view = render(<SecretOnce clientId='zxc_notes' secret='zxs_once' onDone={onDone} />);
    expect(view.getByLabelText('Client ID')).toHaveValue('zxc_notes');
    expect(view.getByLabelText('Client secret')).toHaveValue('zxs_once');
    expect(view.getByText(/will not be shown again/)).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: 'Copy' }));
    expect(await navigator.clipboard.readText()).toBe('zxs_once');
    expect(await view.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    await user.click(view.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledOnce();
  });

  it('shows only the id for a public client, which has no secret', () => {
    const view = render(<SecretOnce clientId='zxc_phone' secret={null} onDone={vi.fn()} />);
    expect(view.getByLabelText('Client ID')).toHaveValue('zxc_phone');
    expect(view.queryByLabelText('Client secret')).toBeNull();
  });
});
