// SPDX-License-Identifier: AGPL-3.0-or-later
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { REVOKED_TEXT, WorldView } from './WorldView';

describe('WorldView', () => {
  it.each([
    ['live', 'Live'],
    ['connecting', 'Connecting to the table…'],
    ['retrying', 'The table can’t be reached. Trying again…'],
  ] as const)('shows the world while %s, saying so', (status, said) => {
    const view = render(
      <WorldView status={status} revoked={false}>
        <p>The harbour at dusk</p>
      </WorldView>,
    );
    expect(view.getByRole('status')).toHaveTextContent(said);
    expect(view.getByText('The harbour at dusk')).toBeInTheDocument();
  });

  it('says nothing of a stream that is off', () => {
    const view = render(
      <WorldView status='off' revoked={false}>
        <p>The harbour at dusk</p>
      </WorldView>,
    );
    expect(view.getByRole('status')).toBeEmptyDOMElement();
  });

  it('ends the view once access was revoked', () => {
    const view = render(
      <WorldView status='ended' revoked>
        <p>The harbour at dusk</p>
      </WorldView>,
    );
    expect(view.getByRole('status')).toHaveTextContent(REVOKED_TEXT);
    expect(view.queryByText('The harbour at dusk')).not.toBeInTheDocument();
  });
});
