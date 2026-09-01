import type {
  CatalogUsageRepository,
  GlobalCatalogReader,
  PersonalCatalogRepository,
} from '../application';
import { EMPTY_PERSONAL_CATALOG_REFERENCE_DATA, type CatalogUsageSignal } from '../domain';
import type { CatalogItem, Category, DomainTimestamp } from '@/shared/types';

export function catalogTestTimestamp(milliseconds: number): DomainTimestamp {
  return {
    seconds: Math.floor(milliseconds / 1_000),
    nanoseconds: (milliseconds % 1_000) * 1_000_000,
    toDate: () => new Date(milliseconds),
    toMillis: () => milliseconds,
  };
}

export function catalogTestItem(overrides: Partial<CatalogItem> = {}): CatalogItem {
  const source = overrides.source ?? 'personal';
  return {
    id: overrides.id ?? 'item-a',
    source,
    ownerUid: source === 'personal' ? (overrides.ownerUid ?? 'user-a') : undefined,
    name: overrides.name ?? 'Arroz',
    normalizedName: overrides.normalizedName ?? 'arroz',
    categoryId: overrides.categoryId ?? 'alimentos',
    defaultUnit: overrides.defaultUnit ?? { name: 'pacote', abbreviation: 'pct' },
    tags: overrides.tags ?? [],
    basedOnGlobalItemId: overrides.basedOnGlobalItemId ?? null,
    aliases: overrides.aliases ?? [],
    searchTokens: overrides.searchTokens ?? ['arroz'],
    searchPrefixes: overrides.searchPrefixes ?? ['a', 'ar', 'arr', 'arro', 'arroz'],
    favorite: overrides.favorite ?? false,
    archived: overrides.archived ?? false,
    deletedAt: overrides.deletedAt ?? null,
    createdAt: overrides.createdAt ?? catalogTestTimestamp(1_700_000_000_000),
    updatedAt: overrides.updatedAt ?? catalogTestTimestamp(1_700_000_000_000),
  };
}

export function catalogTestCategory(overrides: Partial<Category> = {}): Category {
  const source = overrides.source ?? 'global';
  return {
    id: overrides.id ?? 'alimentos',
    kind: overrides.kind ?? 'item',
    source,
    ownerUid: source === 'personal' ? (overrides.ownerUid ?? 'user-a') : undefined,
    name: overrides.name ?? 'Alimentos',
    normalizedName: overrides.normalizedName ?? 'alimentos',
    archived: overrides.archived ?? false,
    deletedAt: overrides.deletedAt ?? null,
  };
}

export function createPersonalCatalogRepositoryStub(
  overrides: Partial<PersonalCatalogRepository> = {},
): PersonalCatalogRepository {
  return {
    watchItems: (_input, observer) => {
      observer.next({
        items: [],
        hasMore: false,
        fromCache: false,
        hasPendingWrites: false,
      });
      return () => undefined;
    },
    watchDeletedItems: (_input, observer) => {
      observer.next({
        items: [],
        hasMore: false,
        fromCache: false,
        hasPendingWrites: false,
      });
      return () => undefined;
    },
    watchReferenceData: (_actorUid, observer) => {
      observer.next({
        data: EMPTY_PERSONAL_CATALOG_REFERENCE_DATA,
        fromCache: false,
        hasPendingWrites: false,
      });
      return () => undefined;
    },
    getItem: () => Promise.resolve(null),
    findByGlobalItemId: () => Promise.resolve(null),
    createItem: (command) =>
      Promise.resolve(
        catalogTestItem({
          id: 'created-item',
          ownerUid: command.actorUid,
          name: command.name,
          normalizedName: command.normalizedName,
          categoryId: command.categoryId,
          defaultUnit: command.defaultUnit,
          tags: [...command.tags],
          aliases: [...command.aliases],
          basedOnGlobalItemId: command.basedOnGlobalItemId,
          favorite: command.favorite,
        }),
      ),
    updateItem: () => Promise.resolve(),
    setFavorite: () => Promise.resolve(),
    setArchived: () => Promise.resolve(),
    softDeleteItem: () => Promise.resolve(),
    restoreDeletedItem: () => Promise.resolve(),
    purgeItem: () => Promise.resolve(),
    ...overrides,
  };
}

export function createGlobalCatalogReaderStub(
  items: readonly CatalogItem[] = [],
  categories: readonly Category[] = [],
  overrides: Partial<GlobalCatalogReader> = {},
): GlobalCatalogReader {
  return {
    getItem: (itemId) => Promise.resolve(items.find((item) => item.id === itemId) ?? null),
    listItems: () => Promise.resolve(items),
    searchItems: () => Promise.resolve(items),
    subscribeToSearch: (_term, observer) => {
      observer.next({ data: items, fromCache: false, hasPendingWrites: false });
      return () => undefined;
    },
    listCategories: () => Promise.resolve(categories),
    ...overrides,
  };
}

export function createCatalogUsageRepositoryStub(
  signals: readonly CatalogUsageSignal[] = [],
  overrides: Partial<CatalogUsageRepository> = {},
): CatalogUsageRepository {
  return {
    watchUsage: (_actorUid, observer) => {
      observer.next({ signals, fromCache: false, hasPendingWrites: false });
      return () => undefined;
    },
    ...overrides,
  };
}
