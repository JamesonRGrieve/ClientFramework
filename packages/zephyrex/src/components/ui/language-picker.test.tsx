// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LanguagePicker, canonicalLanguage, languageName } from './language-picker';

const LEGACY = 'English_Canada';

function Picker({ value, onChange }: { value: string | null; onChange: (tag: string | null) => void }): React.JSX.Element {
  return (
    <>
      <span id='language'>Language</span>
      <LanguagePicker
        value={value}
        onChange={onChange}
        labelledBy='language'
        locale='en'
        languages={['en', 'en-CA', 'fr-CA']}
      />
    </>
  );
}

describe('canonicalLanguage', () => {
  it('keeps the well-formed tags the server takes, in canonical case', () => {
    expect(canonicalLanguage('en')).toBe('en');
    expect(canonicalLanguage('en-ca')).toBe('en-CA');
    expect(canonicalLanguage('zh-hant-tw')).toBe('zh-Hant-TW');
    expect(canonicalLanguage('es-419')).toBe('es-419');
  });

  it('refuses what the server refuses with a 422', () => {
    for (const tag of [
      'en_CA',
      'en-u-ca-buddhist',
      'x-private',
      'en-x-foo',
      'fr-ÇA',
      'en CA',
      ' en',
      'English',
      `en-${'a'.repeat(40)}`,
    ]) {
      expect(canonicalLanguage(tag)).toBeNull();
    }
  });
});

describe('languageName', () => {
  it('names a tag in the given language, or gives the tag back', () => {
    expect(languageName('fr-CA', 'en')).toBe('Canadian French');
    expect(languageName('not a tag', 'en')).toBe('not a tag');
  });
});

describe('LanguagePicker', () => {
  it('stores the chosen tag', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Picker value={null} onChange={onChange} />);
    await user.click(screen.getByRole('combobox', { name: 'Language' }));
    await user.click(screen.getByRole('option', { name: /Canadian French/ }));
    expect(onChange).toHaveBeenCalledWith('fr-CA');
  });

  it('shows an older stored value as it is, and keeps it selectable', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Picker value={LEGACY} onChange={onChange} />);
    expect(screen.getByRole('combobox', { name: 'Language' })).toHaveTextContent(LEGACY);
    await user.click(screen.getByRole('combobox', { name: 'Language' }));
    await user.click(screen.getByRole('option', { name: new RegExp(LEGACY) }));
    expect(onChange).toHaveBeenCalledWith(LEGACY);
  });

  it('clears to no language', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Picker value='en' onChange={onChange} />);
    await user.click(screen.getByRole('combobox', { name: 'Language' }));
    await user.click(screen.getByRole('option', { name: 'No language' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
