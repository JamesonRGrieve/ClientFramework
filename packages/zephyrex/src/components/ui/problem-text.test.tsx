// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProblemText } from './problem-text';

const DESTRUCTIVE = 'text-destructive';

describe('ProblemText', () => {
  it('announces the problem as an alert, in the destructive tone', () => {
    render(<ProblemText>That email is already invited.</ProblemText>);
    const shown = screen.getByRole('alert');
    expect(shown).toHaveTextContent('That email is already invited.');
    expect(shown).toHaveClass('text-sm', DESTRUCTIVE);
  });

  it('takes the caller’s classes beside its own', () => {
    render(<ProblemText className='mt-2'>Too long.</ProblemText>);
    expect(screen.getByRole('alert')).toHaveClass('mt-2', DESTRUCTIVE);
  });

  it('announces an outcome politely as a status, in the text’s own colour', () => {
    render(<ProblemText tone='status'>Invitation sent.</ProblemText>);
    const shown = screen.getByRole('status');
    expect(shown).toHaveTextContent('Invitation sent.');
    expect(shown).toHaveClass('text-sm');
    expect(shown).not.toHaveClass(DESTRUCTIVE);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([null, undefined, ''])('renders nothing for %o', (none) => {
    const { container } = render(<ProblemText>{none}</ProblemText>);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
