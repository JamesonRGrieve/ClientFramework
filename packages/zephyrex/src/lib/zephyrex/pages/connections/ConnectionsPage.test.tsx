// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { PageWithSlots } from '../../PageSlots';
import { Connections } from './Connections';
import { CONNECTIONS_PAGE, ConnectionsPage } from './ConnectionsPage';

describe('ConnectionsPage', () => {
  it('names the page and renders the connections under its page slot', () => {
    expect(ConnectionsPage()).toMatchObject({
      props: {
        title: '',
        children: {
          type: PageWithSlots,
          props: {
            name: CONNECTIONS_PAGE,
            children: [{ type: 'h1', props: { children: 'Connections' } }, { props: { children: { type: Connections } } }],
          },
        },
      },
    });
  });
});
