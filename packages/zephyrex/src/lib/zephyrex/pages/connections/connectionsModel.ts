// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ProviderInstance, ScopedProvider } from '../../providerScope';

/** A server extension, as the connections page names it. */
interface ConnectionExtension {
  id: string;
  name: string;
}

/** Something an extension can do (GET /v1/ability). */
interface ConnectionAbility {
  id: string;
  extension_id: string;
  name: string;
  friendly_name?: string | null | undefined;
}

/** A provider supports an extension (GET /v1/provider/extension). */
export interface ProviderExtension {
  id: string;
  provider_id: string;
  extension_id: string;
}

/** A provider's support for an extension covers this ability (GET /v1/extension/ability/provider). */
interface ProviderExtensionAbility {
  id: string;
  provider_extension_id: string;
  ability_id: string;
}

/**
 * Whether an ability is on for an instance (GET /v1/extension/ability/provider/instance). No row
 * means off.
 */
interface InstanceAbility {
  id: string;
  provider_instance_id: string;
  provider_extension_ability_id: string;
  state?: boolean | null | undefined;
}

/** A rotation of provider instances (GET /v1/rotation). */
interface ConnectionRotation {
  id: string;
  name: string;
  description?: string | null | undefined;
  extension_id?: string | null | undefined;
}

/** An instance in a rotation (GET /v1/rotation/provider/instance). */
interface RotationMember {
  id: string;
  rotation_id: string;
  provider_instance_id: string;
}

/** Everything the connections page reads. */
export interface ConnectionsCatalog {
  extensions: readonly ConnectionExtension[];
  abilities: readonly ConnectionAbility[];
  providers: readonly ScopedProvider[];
  providerExtensions: readonly ProviderExtension[];
  providerAbilities: readonly ProviderExtensionAbility[];
  instances: readonly ProviderInstance[];
  instanceAbilities: readonly InstanceAbility[];
  rotations: readonly ConnectionRotation[];
  members: readonly RotationMember[];
}

/** What the user has narrowed to, from the top level down; `null` means "any". */
export interface ConnectionSelection {
  extensionId: string | null;
  abilityId: string | null;
  instanceId: string | null;
  rotationId: string | null;
}

export const NO_CONNECTION_SELECTION: ConnectionSelection = {
  extensionId: null,
  abilityId: null,
  instanceId: null,
  rotationId: null,
};

/** A provider in scope, with the extensions and abilities it brings to it. */
interface ScopedConnectionProvider {
  provider: ScopedProvider;
  extensions: ConnectionExtension[];
  abilities: ConnectionAbility[];
}

/** An instance in scope. `abilityOn` says whether the chosen ability is on for it; `null` when none is chosen. */
interface ScopedConnectionInstance {
  instance: ProviderInstance;
  provider: ScopedProvider | null;
  abilityOn: boolean | null;
}

/** A rotation in scope, with the instances in it that the user can see. */
interface ScopedConnectionRotation {
  rotation: ConnectionRotation;
  instances: ProviderInstance[];
}

/** What each level offers to choose from, and what the page lists. */
interface ScopedConnections {
  /** The choices at each level, given the levels above it. */
  options: {
    extensions: ConnectionExtension[];
    abilities: ConnectionAbility[];
    instances: ProviderInstance[];
    rotations: ConnectionRotation[];
  };
  providers: ScopedConnectionProvider[];
  instances: ScopedConnectionInstance[];
  rotations: ScopedConnectionRotation[];
}

export const abilityLabel = (ability: ConnectionAbility): string =>
  ability.friendly_name !== undefined && ability.friendly_name !== null && ability.friendly_name !== ''
    ? ability.friendly_name
    : ability.name;

const byName = <T extends { name: string }>(a: T, b: T): number => a.name.localeCompare(b.name);

/** The provider-extension rows the extension and ability allow. */
function supportInScope(catalog: ConnectionsCatalog, selection: ConnectionSelection): ProviderExtension[] {
  const { extensionId, abilityId } = selection;
  const offering =
    abilityId === null
      ? null
      : new Set(
          catalog.providerAbilities.filter((row) => row.ability_id === abilityId).map((row) => row.provider_extension_id),
        );
  return catalog.providerExtensions.filter(
    (row) => (extensionId === null || row.extension_id === extensionId) && (offering === null || offering.has(row.id)),
  );
}

/** Whether the chosen ability is on for `instance`: a row with state on, through its provider's support. */
function abilityOnFor(
  catalog: ConnectionsCatalog,
  support: readonly ProviderExtension[],
  abilityId: string,
  instance: ProviderInstance,
): boolean {
  const supportIds = new Set(support.filter((row) => row.provider_id === instance.provider_id).map((row) => row.id));
  const abilityRows = new Set(
    catalog.providerAbilities
      .filter((row) => row.ability_id === abilityId && supportIds.has(row.provider_extension_id))
      .map((row) => row.id),
  );
  return catalog.instanceAbilities.some(
    (row) =>
      row.provider_instance_id === instance.id && abilityRows.has(row.provider_extension_ability_id) && row.state !== false,
  );
}

/** The rotations the instances reach, and, while no instance is chosen, those made for the extension. */
function rotationsInScope(
  catalog: ConnectionsCatalog,
  selection: ConnectionSelection,
  instanceIds: ReadonlySet<string>,
): ConnectionRotation[] {
  const narrowed = selection.extensionId !== null || selection.abilityId !== null || selection.instanceId !== null;
  if (!narrowed) {
    return [...catalog.rotations];
  }
  const reached = new Set(
    catalog.members.filter((member) => instanceIds.has(member.provider_instance_id)).map((member) => member.rotation_id),
  );
  const forExtension = (rotation: ConnectionRotation): boolean =>
    selection.instanceId === null &&
    selection.abilityId === null &&
    selection.extensionId !== null &&
    rotation.extension_id === selection.extensionId;
  return catalog.rotations.filter((rotation) => reached.has(rotation.id) || forExtension(rotation));
}

/**
 * Narrow from the top level down: an extension, then one of its abilities, then an instance of a
 * provider offering them, then a rotation that instance is in. Each level offers only what the
 * levels above allow; a chosen rotation narrows the instances and providers listed to its own.
 */
export function scopeConnections(catalog: ConnectionsCatalog, selection: ConnectionSelection): ScopedConnections {
  const { abilityId, extensionId, instanceId, rotationId } = selection;
  const narrowedAbove = extensionId !== null || abilityId !== null;
  const support = supportInScope(catalog, selection);
  const supportedProviders = new Set(support.map((row) => row.provider_id));
  const instanceOptions = catalog.instances
    .filter((instance) => !narrowedAbove || supportedProviders.has(instance.provider_id))
    .toSorted(byName);
  const chosenInstances = instanceOptions.filter((instance) => instanceId === null || instance.id === instanceId);
  const rotationOptions = rotationsInScope(
    catalog,
    selection,
    new Set(chosenInstances.map((instance) => instance.id)),
  ).toSorted(byName);
  const chosenRotations = rotationOptions.filter((rotation) => rotationId === null || rotation.id === rotationId);

  const inRotation =
    rotationId === null
      ? null
      : new Set(catalog.members.filter((member) => member.rotation_id === rotationId).map((m) => m.provider_instance_id));
  const listedInstances = chosenInstances.filter((instance) => inRotation === null || inRotation.has(instance.id));
  // A chosen instance or rotation narrows the providers to the ones behind the instances listed.
  const behindListed =
    instanceId === null && rotationId === null ? null : new Set(listedInstances.map((instance) => instance.provider_id));
  const providerById = new Map(catalog.providers.map((provider) => [provider.id, provider]));
  const extensionById = new Map(catalog.extensions.map((extension) => [extension.id, extension]));
  const abilityById = new Map(catalog.abilities.map((ability) => [ability.id, ability]));

  const providers = catalog.providers
    .filter(
      (provider) => (!narrowedAbove || supportedProviders.has(provider.id)) && (behindListed?.has(provider.id) ?? true),
    )
    .map((provider) => {
      const rows = (narrowedAbove ? support : catalog.providerExtensions).filter((row) => row.provider_id === provider.id);
      const rowIds = new Set(rows.map((row) => row.id));
      const abilityIds = new Set(
        catalog.providerAbilities.filter((row) => rowIds.has(row.provider_extension_id)).map((row) => row.ability_id),
      );
      return {
        provider,
        extensions: rows.flatMap((row) => extensionById.get(row.extension_id) ?? []).toSorted(byName),
        abilities: [...abilityIds].flatMap((id) => abilityById.get(id) ?? []).toSorted(byName),
      };
    })
    .toSorted((a, b) => a.provider.name.localeCompare(b.provider.name));

  const instanceById = new Map(catalog.instances.map((instance) => [instance.id, instance]));
  return {
    options: {
      extensions: catalog.extensions.toSorted(byName),
      abilities: catalog.abilities
        .filter((ability) => extensionId === null || ability.extension_id === extensionId)
        .toSorted(byName),
      instances: instanceOptions,
      rotations: rotationOptions,
    },
    providers,
    instances: listedInstances.map((instance) => ({
      instance,
      provider: providerById.get(instance.provider_id) ?? null,
      abilityOn: abilityId === null ? null : abilityOnFor(catalog, support, abilityId, instance),
    })),
    rotations: chosenRotations.map((rotation) => ({
      rotation,
      instances: catalog.members
        .filter((member) => member.rotation_id === rotation.id)
        .flatMap((member) => instanceById.get(member.provider_instance_id) ?? [])
        .toSorted(byName),
    })),
  };
}

/**
 * The selection after the user changes one level: an ability brings its extension with it, and
 * each level below the one changed is dropped where the new choice no longer offers it.
 */
export function chooseConnection(
  catalog: ConnectionsCatalog,
  selection: ConnectionSelection,
  change: Partial<ConnectionSelection>,
): ConnectionSelection {
  const next = { ...selection, ...change };
  if (change.abilityId !== undefined && change.abilityId !== null) {
    const ability = catalog.abilities.find((row) => row.id === change.abilityId);
    if (ability !== undefined) {
      next.extensionId = ability.extension_id;
    }
  }
  if (
    next.abilityId !== null &&
    !catalog.abilities.some((row) => row.id === next.abilityId && row.extension_id === next.extensionId)
  ) {
    next.abilityId = null;
  }
  const { options } = scopeConnections(catalog, { ...next, instanceId: null, rotationId: null });
  if (next.instanceId !== null && !options.instances.some((row) => row.id === next.instanceId)) {
    next.instanceId = null;
  }
  const { options: below } = scopeConnections(catalog, { ...next, rotationId: null });
  if (next.rotationId !== null && !below.rotations.some((row) => row.id === next.rotationId)) {
    next.rotationId = null;
  }
  return next;
}
