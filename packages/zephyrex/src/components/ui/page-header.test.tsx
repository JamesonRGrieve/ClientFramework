// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageHeader } from './page-header';

const PEOPLE = 'People';

describe('PageHeader', () => {
  it('titles the page, says what it is for, and holds its actions', () => {
    const view = render(
      <PageHeader
        title={PEOPLE}
        description='Everyone you have recorded.'
        meta='7 people'
        actions={<button type='button'>Add person</button>}
      />,
    );
    expect(view.getByRole('heading', { level: 1, name: PEOPLE })).toBeInTheDocument();
    expect(view.getByText('Everyone you have recorded.')).toBeInTheDocument();
    expect(view.getByText('7 people')).toBeInTheDocument();
    expect(view.getByRole('button', { name: 'Add person' })).toBeInTheDocument();
  });

  it('is only a title when given only a title', () => {
    const view = render(<PageHeader title={PEOPLE} />);
    expect(view.container.querySelectorAll('p')).toHaveLength(0);
    expect(view.queryByRole('button')).toBeNull();
    expect(view.queryByRole('link')).toBeNull();
  });

  it('links back to where the page came from, above its title', () => {
    const view = render(<PageHeader title='The Hobbit' back={{ href: '/book', label: 'Books' }} />);
    const back = view.getByRole('link', { name: 'Books' });
    expect(back).toHaveAttribute('href', '/book');
    const heading = view.getByRole('heading', { level: 1, name: 'The Hobbit' });
    expect(heading.previousElementSibling).toBe(back);
  });

  it('puts a count beside the title, on its row but outside the heading’s name', () => {
    const view = render(<PageHeader title={PEOPLE} titleAside={<span>12</span>} />);
    const heading = view.getByRole('heading', { level: 1, name: PEOPLE });
    const count = view.getByText('12');
    expect(heading).not.toContainElement(count);
    expect(heading.nextElementSibling).toBe(count);
  });

  it('wraps a long unbroken title (a URL) instead of widening the page', () => {
    const view = render(<PageHeader title='https://example.com/a/very/long/calendar/feed.ics' />);
    expect(view.getByRole('heading', { level: 1 })).toHaveClass('[overflow-wrap:anywhere]', 'min-w-0');
  });

  it('gives its h1 the id a section names itself by', () => {
    const view = render(
      <section aria-labelledby='people-title'>
        <PageHeader title={PEOPLE} id='people-title' />
      </section>,
    );
    expect(view.getByRole('region', { name: PEOPLE })).toBeInTheDocument();
  });
});
