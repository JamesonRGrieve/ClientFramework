// SPDX-License-Identifier: AGPL-3.0-or-later
import userEvent from '@testing-library/user-event';
import { useRouter } from 'next/navigation.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SubmitJobForm } from './SubmitJobForm';
import { renderTuning } from './testing.mocks';
import { ACCOUNT_ID, READ_ONLY_ACCOUNT_ID, tuningFixture } from './tuning.mocks';

const START = { name: 'Start the job' };
const ACCOUNT = 'Account';
const MODEL = 'Model to tune';
const TRAINING = 'Training file';
const DATASET = '{"messages":[{"role":"user","content":"Hi"},{"role":"assistant","content":"Hello"}]}\n';

const dataset = (text = DATASET): File => new File([text], 'train.jsonl', { type: 'application/jsonl' });

describe('SubmitJobForm', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('offers only the fine-tuning accounts', async () => {
    const view = renderTuning(<SubmitJobForm />);
    const account = view.getByLabelText(ACCOUNT);
    await view.findByRole('option', { name: 'Research account' });
    expect([...account.querySelectorAll('option')].map((option) => option.textContent)).toEqual([
      'Choose an account',
      'Research account',
      'Shared account',
    ]);
  });

  it('uploads the training file with the settings given, then opens the new job', async () => {
    const store = tuningFixture();
    const push = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ ...vi.mocked(useRouter)(), push });
    const user = userEvent.setup();
    const view = renderTuning(<SubmitJobForm />, store);
    await view.findByRole('option', { name: 'Research account' });
    await user.selectOptions(view.getByLabelText(ACCOUNT), ACCOUNT_ID);
    await user.type(view.getByLabelText(MODEL), 'gpt-4o-mini-2024-07-18');
    await user.upload(view.getByLabelText(TRAINING), dataset());
    await user.type(view.getByLabelText('Epochs (optional)'), '2');
    await user.click(view.getByRole('button', START));
    await vi.waitFor(() => {
      expect(push).toHaveBeenCalledWith('/tuning/job-1');
    });
    expect(store.submitted).toEqual([
      { provider_instance_id: ACCOUNT_ID, base_model: 'gpt-4o-mini-2024-07-18', training_data: DATASET, n_epochs: 2 },
    ]);
  });

  it('says what is missing before sending anything', async () => {
    const store = tuningFixture();
    const user = userEvent.setup();
    const view = renderTuning(<SubmitJobForm />, store);
    await view.findByRole('option', { name: 'Research account' });
    await user.click(view.getByRole('button', START));
    expect(await view.findByRole('alert')).toHaveTextContent('Choose the account to train on.');
    expect(store.submitted).toEqual([]);
  });

  it('says plainly when the account may be seen but not used, or the provider refuses its key', async () => {
    const store = tuningFixture();
    const user = userEvent.setup();
    const view = renderTuning(<SubmitJobForm />, store);
    await view.findByRole('option', { name: 'Shared account' });
    await user.selectOptions(view.getByLabelText(ACCOUNT), READ_ONLY_ACCOUNT_ID);
    await user.type(view.getByLabelText(MODEL), 'gpt-4o-mini');
    await user.upload(view.getByLabelText(TRAINING), dataset());
    await user.click(view.getByRole('button', START));
    expect(await view.findByRole('alert')).toHaveTextContent('You can see this account but not run jobs on it.');
    store.mood = 'key-refused';
    await user.selectOptions(view.getByLabelText(ACCOUNT), ACCOUNT_ID);
    await user.click(view.getByRole('button', START));
    expect(await view.findByRole('alert')).toHaveTextContent('The provider refused this account’s API key.');
  });
});
