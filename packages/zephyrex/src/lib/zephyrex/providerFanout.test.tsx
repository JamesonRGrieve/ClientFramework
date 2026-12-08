// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * How far a config handed down again reaches: each reader of the provider's contexts counts its own
 * renders (a probe inside the component, under memo, so only a context change can render it), and
 * the counts are printed per scenario and held to its budget.
 */
import { render } from '@testing-library/react';
import { memo, type ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { useClient } from './hooks';
import { usePageSlots } from './PageSlots';
import type { ZephyrexClientExtension, ZephyrexConfig } from './types';
import { ZephyrexProvider, useZephyrexConfig } from './ZephyrexProvider';
import { withoutSession } from '@/testing/session';
import { testConfig } from '@/testing/TestWrapper';

const counts = new Map<string, number>();
const seen = (name: string): void => {
  counts.set(name, (counts.get(name) ?? 0) + 1);
};

const ConfigReader = memo(function ConfigProbe(): ReactElement {
  seen('useZephyrexConfig');
  return <p>{useZephyrexConfig().config.app.name}</p>;
});
const SlotReader = memo(function SlotProbe(): ReactElement {
  seen('usePageSlots');
  return <p>{usePageSlots('team').length}</p>;
});
const ClientReader = memo(function ClientProbe(): ReactElement {
  seen('useClient');
  return <p>{useClient().url('/v1/user')}</p>;
});

const Readers = memo(function AllReaders(): ReactElement {
  return (
    <>
      <ConfigReader />
      <SlotReader />
      <ClientReader />
    </>
  );
});

const EXTENSIONS: ZephyrexClientExtension[] = [
  {
    name: 'notes',
    navItems: [{ title: 'Notes', url: '/notes' }],
    pageSlots: { team: [{ position: 'after', component: () => null }] },
  },
];
const BASE: ZephyrexConfig = { ...testConfig, extensions: EXTENSIONS };
const READERS = ['useZephyrexConfig', 'usePageSlots', 'useClient'] as const;

interface Scenario {
  label: string;
  next: () => ZephyrexConfig;
  /** The most renders of each reader, in READERS' order. */
  budget: readonly [number, number, number];
}

/**
 * The same object; an equal one, as a layout building its config inline hands down; one whose
 * extensions were rebuilt too; a real change. Each config reader renders once for any new config
 * object (ZephyrexProvider says why); the page slots only when the slots or extensions change.
 */
const SCENARIOS: Scenario[] = [
  { label: 'same config', next: () => BASE, budget: [0, 0, 0] },
  { label: 'equal config', next: () => ({ ...BASE, app: { ...BASE.app }, server: { ...BASE.server } }), budget: [1, 0, 0] },
  {
    label: 'equal config, extensions rebuilt',
    next: () => ({ ...BASE, extensions: EXTENSIONS.map((ext) => ({ ...ext })) }),
    budget: [1, 1, 0],
  },
  { label: 'app name changed', next: () => ({ ...BASE, app: { ...BASE.app, name: 'Renamed' } }), budget: [1, 0, 0] },
];

describe('the provider’s fan-out when its parent renders again', () => {
  it.each(SCENARIOS)('$label', ({ label, next, budget }) => {
    // Signed out, the provider asks the server nothing: what renders is the config alone.
    withoutSession();
    const view = render(
      <ZephyrexProvider config={BASE}>
        <Readers />
      </ZephyrexProvider>,
    );
    counts.clear();
    view.rerender(
      <ZephyrexProvider config={next()}>
        <Readers />
      </ZephyrexProvider>,
    );
    const renders = READERS.map((name) => counts.get(name) ?? 0);
    console.info(`[fan-out] ${label}: ${READERS.map((name, i) => `${name}=${String(renders[i])}`).join(' ')}`);
    expect(renders).toEqual([...budget]);
  });
});
