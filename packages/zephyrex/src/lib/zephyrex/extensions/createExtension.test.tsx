// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { createExtension } from './createExtension';

/** Stands in for a missing settings panel, so the heading assertion fails plainly. */
const NoPanel = (): ReactElement => <p>No settings panel</p>;

describe('createExtension', () => {
  it('names the server extension it pairs with by its own name', () => {
    expect(createExtension('email')).toMatchObject({ name: 'email', serverExtension: 'email' });
  });

  it('titles a snake_case name word by word, unless a display name is given', () => {
    expect(createExtension('auth_magic_link').displayName).toBe('Auth Magic Link');
    expect(createExtension('meta_sdk_ts').displayName).toBe('Meta Sdk Ts');
    expect(createExtension('email').displayName).toBe('Email');
    expect(createExtension('acl_rbac', { displayName: 'Role-Based Access Control' }).displayName).toBe(
      'Role-Based Access Control',
    );
  });

  it('gives a settings panel titled with the display name', () => {
    const Panel = createExtension('secret_vault').settingsPanel ?? NoPanel;
    render(<Panel />);
    expect(screen.getByRole('heading', { name: 'Secret Vault Settings' })).toBeInTheDocument();
  });

  it('lets an override win over every default but the name and its server extension', () => {
    const Own = (): null => null;
    const made = createExtension('quota', { description: 'Caps', settingsPanel: Own, navItems: [] });
    expect(made).toMatchObject({ name: 'quota', serverExtension: 'quota', description: 'Caps', navItems: [] });
    expect(made.settingsPanel).toBe(Own);
  });
});
