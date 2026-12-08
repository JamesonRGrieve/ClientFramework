// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PrivacyPage } from './PrivacyPage';
import { TestWrapper } from '@/testing/TestWrapper';

/** The h1 the page adds above a policy without its own title. */
const TITLE = 'Privacy policy';

describe('PrivacyPage', () => {
  it('heads a policy without its own title with the one h1, and lays a table out as a table', () => {
    const view = render(
      <TestWrapper>
        <PrivacyPage content={'We keep what we need.\n\n| What | How long |\n| --- | --- |\n| Email | Until you leave |'} />
      </TestWrapper>,
    );
    expect(view.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(view.getByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument();
    expect(view.getByRole('table')).toHaveTextContent('Until you leave');
    expect(view.queryByRole('button', { name: /^Copy row/ })).toBeNull();
  });

  it('renders the policy Markdown the app passes in, its own title as the one h1', () => {
    const view = render(
      <TestWrapper>
        <PrivacyPage content={'# Our Policy\n\nWe keep what we need.'} />
      </TestWrapper>,
    );
    expect(view.getByRole('heading', { name: 'Our Policy' })).toBeInTheDocument();
    expect(view.queryByRole('heading', { name: TITLE })).toBeNull();
    expect(view.getByText('We keep what we need.')).toBeInTheDocument();
  });

  it('counts a title after leading blank lines as the policy’s own, but not a deeper heading', () => {
    const titled = render(
      <TestWrapper>
        <PrivacyPage content={'\n\n# Our Policy\n\nText.'} />
      </TestWrapper>,
    );
    expect(titled.queryByRole('heading', { name: TITLE })).toBeNull();
    titled.unmount();
    const untitled = render(
      <TestWrapper>
        <PrivacyPage content={'## What we keep\n\nText.'} />
      </TestWrapper>,
    );
    expect(untitled.getByRole('heading', { level: 1, name: TITLE })).toBeInTheDocument();
  });
});
