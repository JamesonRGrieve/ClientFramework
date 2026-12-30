// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import * as connections from './index';

describe('zephyrex/pages/connections', () => {
  it('publishes the connections page, its slot name and its path', () => {
    expect(Object.keys(connections).sort()).toEqual(['CONNECTIONS_PAGE', 'CONNECTIONS_PATH', 'ConnectionsPage']);
    expect(connections.CONNECTIONS_PAGE).toBe('connections');
    expect(connections.CONNECTIONS_PATH).toBe('/connections');
  });
});
