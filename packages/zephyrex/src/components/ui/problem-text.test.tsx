// SPDX-License-Identifier: AGPL-3.0-or-later
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProblemText } from './problem-text';

describe('ProblemText', () => {
  it('announces the problem as an alert, in the destructive tone', () => {
    render(<ProblemText>That email is already invited.</ProblemText>);
    const shown = screen.getByRole('alert');
    expect(shown).toHaveTextContent('That email is already invited.');
    expect(shown).toHaveClass('text-sm', 'text-destructive');
  });

  it('takes the caller’s classes beside its own', () => {
    render(<ProblemText className='mt-2'>Too long.</ProblemText>);
    expect(screen.getByRole('alert')).toHaveClass('mt-2', 'text-destructive');
  });

  it.each([null, undefined, ''])('renders nothing for %o', (none) => {
    const { container } = render(<ProblemText>{none}</ProblemText>);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
