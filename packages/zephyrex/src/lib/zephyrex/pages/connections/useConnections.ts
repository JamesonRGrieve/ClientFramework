// SPDX-License-Identifier: AGPL-3.0-or-later
'use client';

import { useMemo } from 'react';
import { z } from 'zod';
import { useProviders, useServerExtensions } from '../../hooks';
import { useList } from '../../useList';
import { useProviderExtensionLinks, useProviderInstances } from '../../useProviderInstances';
import type { ConnectionsCatalog, ProviderExtension } from './connectionsModel';

const optionalText = z.string().nullable().optional();

const AbilitySchema = z.object({
  id: z.string(),
  extension_id: z.string(),
  name: z.string(),
  friendly_name: optionalText,
});
const ProviderAbilitySchema = z.object({ id: z.string(), provider_extension_id: z.string(), ability_id: z.string() });
const InstanceAbilitySchema = z.object({
  id: z.string(),
  provider_instance_id: z.string(),
  provider_extension_ability_id: z.string(),
  state: z.boolean().nullable().optional(),
});
const RotationSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: optionalText,
  extension_id: optionalText,
});
const MemberSchema = z.object({ id: z.string(), rotation_id: z.string(), provider_instance_id: z.string() });

/** A read the page needed that failed: what it was, in words, and a way to ask again. */
interface ConnectionsProblem {
  what: string;
  retry: () => Promise<unknown>;
}

/** The part of the catalog each read fills. */
export type ConnectionsPart = keyof ConnectionsCatalog;

interface ConnectionsRead {
  catalog: ConnectionsCatalog;
  /**
   * The parts whose read has answered. Until then (or after it failed) the catalog holds that part
   * as empty, which says nothing about whether there are any.
   */
  answered: ReadonlySet<ConnectionsPart>;
  /** Some read has not answered yet. */
  loading: boolean;
  problems: ConnectionsProblem[];
}

interface Read {
  data?: readonly unknown[] | undefined;
  error?: Error | undefined;
  mutate: () => Promise<unknown>;
}

/**
 * Everything the connections page shows: the extensions and their abilities, the providers and
 * what they support, the user's instances and which abilities are on for them, and the user's
 * rotations with the instances in each.
 */
export function useConnections(): ConnectionsRead {
  const extensions = useServerExtensions();
  const abilities = useList('/v1/ability', 'abilities', AbilitySchema);
  const providers = useProviders();
  const links = useProviderExtensionLinks();
  const providerAbilities = useList('/v1/extension/ability/provider', 'provider_extension_abilities', ProviderAbilitySchema);
  const instances = useProviderInstances();
  const instanceAbilities = useList(
    '/v1/extension/ability/provider/instance',
    'provider_instance_extension_abilities',
    InstanceAbilitySchema,
  );
  const rotations = useList('/v1/rotation', 'rotations', RotationSchema);
  const members = useList('/v1/rotation/provider/instance', 'rotation_provider_instances', MemberSchema);

  const catalog = useMemo<ConnectionsCatalog>(
    () => ({
      extensions: extensions.data ?? [],
      abilities: abilities.data ?? [],
      providers: providers.data ?? [],
      // A link read without its id can't name the abilities offered through it.
      providerExtensions: (links.data ?? []).flatMap((link): ProviderExtension[] =>
        link.id === undefined ? [] : [{ id: link.id, provider_id: link.provider_id, extension_id: link.extension_id }],
      ),
      providerAbilities: providerAbilities.data ?? [],
      instances: instances.data ?? [],
      instanceAbilities: instanceAbilities.data ?? [],
      rotations: rotations.data ?? [],
      members: members.data ?? [],
    }),
    [
      extensions.data,
      abilities.data,
      providers.data,
      links.data,
      providerAbilities.data,
      instances.data,
      instanceAbilities.data,
      rotations.data,
      members.data,
    ],
  );

  const reads: [ConnectionsPart, string, Read][] = [
    ['extensions', 'the extensions', extensions],
    ['abilities', 'the abilities', abilities],
    ['providers', 'the providers', providers],
    ['providerExtensions', 'which extensions each provider supports', links],
    ['providerAbilities', 'which abilities each provider offers', providerAbilities],
    ['instances', 'the provider instances you can use', instances],
    ['instanceAbilities', 'which abilities are on for those instances', instanceAbilities],
    ['rotations', 'the rotations you can use', rotations],
    ['members', 'the instances in those rotations', members],
  ];
  return {
    catalog,
    answered: new Set(reads.flatMap(([part, , read]) => (read.data === undefined ? [] : [part]))),
    loading: reads.some(([, , read]) => read.data === undefined && read.error === undefined),
    problems: reads.flatMap(([, what, read]) =>
      read.error === undefined ? [] : [{ what, retry: async () => read.mutate() }],
    ),
  };
}
