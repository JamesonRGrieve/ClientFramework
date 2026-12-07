// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, type RenderResult, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PersonForm } from './PersonForm';

const GENDER_WORDS = 'Gender, in their words';
const YEAR_FIELD = 'Year (if known)';

/** Fills the birthday's parts: the month's number, the day and the year ('' for none). */
async function enterBirthday(
  user: UserEvent,
  view: RenderResult,
  [month, day, year]: [string, string, string],
): Promise<void> {
  await user.selectOptions(view.getByLabelText('Month'), month);
  await user.type(view.getByLabelText('Day'), day);
  if (year !== '') {
    await user.type(view.getByLabelText(YEAR_FIELD), year);
  }
}

describe('PersonForm', () => {
  it('saves the details as the server takes them, blanks as null', async () => {
    const onSave = vi.fn(async () => Promise.resolve(null));
    const user = userEvent.setup();
    const view = render(<PersonForm submitLabel='Add person' onSave={onSave} />);
    await user.type(view.getByLabelText('Name'), '  Medora Leigh ');
    await enterBirthday(user, view, ['4', '15', '1814']);
    await user.click(view.getByRole('button', { name: 'Add person' }));
    expect(onSave).toHaveBeenCalledWith({
      name: 'Medora Leigh',
      birth_date: '1814-04-15',
      death_date: null,
      gender: null,
      description: null,
    });
  });

  it('asks for the year of birth, which the server needs, and saves nothing until it is given', async () => {
    const onSave = vi.fn(async () => Promise.resolve(null));
    const user = userEvent.setup();
    const view = render(<PersonForm submitLabel='Save' onSave={onSave} />);
    await enterBirthday(user, view, ['3', '14', '']);
    await user.click(view.getByRole('button', { name: 'Save' }));
    expect(view.getByRole('alert')).toHaveTextContent('Add the year they were born.');
    expect(onSave).not.toHaveBeenCalled();
    await user.type(view.getByLabelText(YEAR_FIELD), '1990');
    await user.click(view.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ birth_date: '1990-03-14' }));
  });

  it('starts from the person being edited', () => {
    const view = render(
      <PersonForm
        person={{ name: 'Ada', birth_date: '1815-12-10T00:00:00', death_date: null, gender: 'female', description: null }}
        submitLabel='Save'
        onSave={async () => Promise.resolve(null)}
      />,
    );
    expect(view.getByLabelText('Name')).toHaveValue('Ada');
    const born = within(view.getByRole('group', { name: 'Born' }));
    expect(born.getByLabelText('Month')).toHaveValue('12');
    expect(born.getByLabelText('Day')).toHaveValue(10);
    expect(born.getByLabelText(YEAR_FIELD)).toHaveValue('1815');
    expect(within(view.getByRole('radiogroup', { name: 'Gender' })).getByRole('radio', { name: 'Female' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('offers Male, Female, Nonbinary and Other, asking for words only for Other', async () => {
    const onSave = vi.fn(async () => Promise.resolve(null));
    const user = userEvent.setup();
    const view = render(<PersonForm submitLabel='Save' onSave={onSave} />);
    const gender = view.getByRole('radiogroup', { name: 'Gender' });
    expect(
      within(gender)
        .getAllByRole('radio')
        .map((option) => option.textContent),
    ).toEqual(['Not recorded', 'Male', 'Female', 'Nonbinary', 'Other']);
    expect(view.queryByLabelText(GENDER_WORDS)).toBeNull();
    await user.click(within(gender).getByRole('radio', { name: 'Nonbinary' }));
    expect(view.queryByLabelText(GENDER_WORDS)).toBeNull();
    await user.click(view.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ gender: 'nonbinary' }));
    await user.click(within(gender).getByRole('radio', { name: 'Other' }));
    await user.type(view.getByLabelText(GENDER_WORDS), 'Genderfluid');
    await user.click(view.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ gender: 'Genderfluid' }));
  });

  it('shows a gender stored in other words as Other, with the words kept', () => {
    const view = render(
      <PersonForm
        person={{ name: 'Kai', birth_date: null, death_date: null, gender: 'Two-spirit', description: null }}
        submitLabel='Save'
        onSave={async () => Promise.resolve(null)}
      />,
    );
    expect(within(view.getByRole('radiogroup', { name: 'Gender' })).getByRole('radio', { name: 'Other' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(view.getByLabelText(GENDER_WORDS)).toHaveValue('Two-spirit');
  });

  it('refuses a death before the birth, and shows why a save failed', async () => {
    const onSave = vi.fn(async () => Promise.resolve('Name is too long'));
    const user = userEvent.setup();
    const view = render(<PersonForm submitLabel='Save' onSave={onSave} />);
    await enterBirthday(user, view, ['1', '1', '1900']);
    await user.type(view.getByLabelText('Died'), '1899-01-01');
    await user.click(view.getByRole('button', { name: 'Save' }));
    expect(view.getByRole('alert')).toHaveTextContent('before the date of birth');
    expect(onSave).not.toHaveBeenCalled();
    await user.clear(view.getByLabelText('Died'));
    await user.click(view.getByRole('button', { name: 'Save' }));
    expect(await view.findByRole('alert')).toHaveTextContent('Name is too long');
  });

  it('with autosave, saves a field as it is left and a gender as it is picked, and nothing unchanged', async () => {
    const onSave = vi.fn(async () => Promise.resolve(null));
    const user = userEvent.setup();
    const view = render(
      <PersonForm
        person={{ name: 'Ada', birth_date: null, death_date: null, gender: null, description: null }}
        submitLabel='Save'
        autosave
        onSave={onSave}
      />,
    );
    expect(view.queryByRole('button', { name: 'Save' })).toBeNull();
    await user.click(view.getByLabelText('Name'));
    await user.tab();
    expect(onSave).not.toHaveBeenCalled();
    await user.type(view.getByLabelText('Name'), ' King');
    await user.tab();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Ada King' }));
    expect(await view.findByText('Saved')).toBeInTheDocument();
    await user.click(view.getByRole('radio', { name: 'Female' }));
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Ada King', gender: 'female' }));
  });
});
