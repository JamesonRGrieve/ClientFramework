// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { cloudExtension as registered } from 'zephyrex/extensions';
import { CloudFiles } from './CloudFiles';
import { cloudExtension } from './extension';

describe('cloudExtension', () => {
  it('is the registered cloud extension, with the cloud files tab for every user', () => {
    expect(cloudExtension).toMatchObject({ name: registered.name, displayName: registered.displayName });
    expect(cloudExtension.managementTabs).toEqual([
      expect.objectContaining({ id: 'cloud-files', label: 'Cloud files', component: CloudFiles }),
    ]);
    expect(cloudExtension.managementTabs?.[0]).not.toHaveProperty('requireRole');
  });
});
