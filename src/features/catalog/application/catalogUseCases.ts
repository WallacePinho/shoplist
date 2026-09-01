import type { CatalogItem } from '@/shared/types';
import { buildSearchIndex, normalizeSearchText } from '@/shared/utils';
import { catalogItemInputSchema, type CatalogItemInput } from '@/shared/validation';
import { entityIdSchema } from '@/shared/validation/primitives';

import type {
  CatalogItemContent,
  PersonalCatalogItemMutationCommand,
  PersonalCatalogRepository,
} from './catalogRepository';

export class CatalogOwnershipError extends Error {
  constructor() {
    super('Somente itens do seu catálogo podem ser alterados.');
    this.name = 'CatalogOwnershipError';
  }
}

export class GlobalCatalogSourceError extends Error {
  constructor() {
    super('O item de origem precisa pertencer ao catálogo global.');
    this.name = 'GlobalCatalogSourceError';
  }
}

function parseActorUid(actorUid: string): string {
  return entityIdSchema.parse(actorUid);
}

function uniqueNormalizedValues(values: readonly string[] | undefined): string[] {
  const result = new Map<string, string>();
  for (const rawValue of values ?? []) {
    const value = rawValue.trim().replace(/\s+/g, ' ');
    const normalized = normalizeSearchText(value);
    if (normalized.length > 0 && !result.has(normalized)) result.set(normalized, value);
  }
  return [...result.values()];
}

export function prepareCatalogItemContent(
  input: CatalogItemInput,
  basedOnGlobalItemId: string | null = input.basedOnGlobalItemId ?? null,
): CatalogItemContent & { readonly favorite: boolean } {
  const values = catalogItemInputSchema.parse(input);
  const aliases = uniqueNormalizedValues(values.aliases);
  const tags = uniqueNormalizedValues(values.tags);
  const searchIndex = buildSearchIndex(values.name, [...aliases, ...tags]);

  return {
    name: values.name,
    normalizedName: searchIndex.normalizedText,
    categoryId: values.categoryId ?? null,
    defaultUnit: values.defaultUnit ?? null,
    tags,
    basedOnGlobalItemId:
      basedOnGlobalItemId === null ? null : entityIdSchema.parse(basedOnGlobalItemId),
    aliases,
    searchTokens: searchIndex.tokens,
    searchPrefixes: searchIndex.prefixes,
    favorite: values.favorite ?? false,
  };
}

function assertOwnedPersonalItem(item: CatalogItem, actorUid: string): void {
  if (item.source !== 'personal' || item.ownerUid !== actorUid) {
    throw new CatalogOwnershipError();
  }
}

export async function createPersonalCatalogItem(
  repository: PersonalCatalogRepository,
  actorUid: string,
  input: CatalogItemInput,
): Promise<CatalogItem> {
  const parsedActorUid = parseActorUid(actorUid);
  const content = prepareCatalogItemContent(input);
  return repository.createItem({ ...content, actorUid: parsedActorUid });
}

export async function createPersonalCatalogItemFromGlobal(
  repository: PersonalCatalogRepository,
  actorUid: string,
  globalItem: CatalogItem,
  input?: CatalogItemInput,
): Promise<CatalogItem> {
  if (globalItem.source !== 'global') throw new GlobalCatalogSourceError();

  const values: CatalogItemInput = input ?? {
    name: globalItem.name,
    categoryId: globalItem.categoryId ?? null,
    defaultUnit: globalItem.defaultUnit ?? null,
    tags: globalItem.tags ?? [],
    aliases: globalItem.aliases ?? [],
    favorite: false,
  };
  const content = prepareCatalogItemContent(values, globalItem.id);
  return repository.createItem({ ...content, actorUid: parseActorUid(actorUid) });
}

export async function updatePersonalCatalogItem(
  repository: PersonalCatalogRepository,
  actorUid: string,
  item: CatalogItem,
  input: CatalogItemInput,
): Promise<void> {
  const parsedActorUid = parseActorUid(actorUid);
  assertOwnedPersonalItem(item, parsedActorUid);
  const content = prepareCatalogItemContent(input, item.basedOnGlobalItemId ?? null);
  await repository.updateItem({
    ...content,
    actorUid: parsedActorUid,
    itemId: entityIdSchema.parse(item.id),
  });
}

function mutationCommand(actorUid: string, item: CatalogItem): PersonalCatalogItemMutationCommand {
  const parsedActorUid = parseActorUid(actorUid);
  assertOwnedPersonalItem(item, parsedActorUid);
  return { actorUid: parsedActorUid, itemId: entityIdSchema.parse(item.id) };
}

export async function setPersonalCatalogItemFavorite(
  repository: PersonalCatalogRepository,
  actorUid: string,
  item: CatalogItem,
  favorite: boolean,
): Promise<void> {
  await repository.setFavorite({ ...mutationCommand(actorUid, item), favorite });
}

export async function setPersonalCatalogItemArchived(
  repository: PersonalCatalogRepository,
  actorUid: string,
  item: CatalogItem,
  archived: boolean,
): Promise<void> {
  await repository.setArchived({ ...mutationCommand(actorUid, item), archived });
}

export async function softDeletePersonalCatalogItem(
  repository: PersonalCatalogRepository,
  actorUid: string,
  item: CatalogItem,
): Promise<void> {
  await repository.softDeleteItem(mutationCommand(actorUid, item));
}

export async function restoreDeletedPersonalCatalogItem(
  repository: PersonalCatalogRepository,
  actorUid: string,
  item: CatalogItem,
): Promise<void> {
  await repository.restoreDeletedItem(mutationCommand(actorUid, item));
}

export async function purgePersonalCatalogItem(
  repository: PersonalCatalogRepository,
  actorUid: string,
  item: CatalogItem,
): Promise<void> {
  await repository.purgeItem(mutationCommand(actorUid, item));
}

export interface SaveGlobalFavoriteResult {
  readonly created: boolean;
  readonly itemId: string;
}

export async function saveGlobalCatalogItemAsFavorite(
  repository: PersonalCatalogRepository,
  actorUid: string,
  globalItem: CatalogItem,
): Promise<SaveGlobalFavoriteResult> {
  if (globalItem.source !== 'global') throw new GlobalCatalogSourceError();
  const parsedActorUid = parseActorUid(actorUid);
  const existing = await repository.findByGlobalItemId(
    parsedActorUid,
    entityIdSchema.parse(globalItem.id),
  );
  if (existing !== null) {
    if (existing.deletedAt != null) {
      await restoreDeletedPersonalCatalogItem(repository, parsedActorUid, existing);
    }
    if (existing.favorite !== true) {
      await setPersonalCatalogItemFavorite(repository, parsedActorUid, existing, true);
    }
    return { created: false, itemId: existing.id };
  }

  const created = await createPersonalCatalogItemFromGlobal(
    repository,
    parsedActorUid,
    globalItem,
    {
      name: globalItem.name,
      categoryId: globalItem.categoryId ?? null,
      defaultUnit: globalItem.defaultUnit ?? null,
      tags: globalItem.tags ?? [],
      aliases: globalItem.aliases ?? [],
      favorite: true,
    },
  );
  return { created: true, itemId: created.id };
}
