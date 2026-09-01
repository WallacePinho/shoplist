import { useCallback, useEffect, useMemo, useState } from 'react';

import type { CatalogItem, Category, ListItem } from '@/shared/types';
import {
  catalogItemMatchesQuery,
  deriveFrequentCatalogItems,
  getCatalogRepositorySearchTerm,
  type CatalogUsageSignal,
} from '@/features/catalog/domain';

import type {
  CatalogReferenceDataSnapshot,
  CatalogUsageSnapshot,
  GlobalCatalogCollectionSnapshot,
  PersonalCatalogItemsSnapshot,
} from '@/features/catalog/application';
import type { ListItemsSnapshot } from '../application';
import type { ItemReferenceData } from '../domain';
import { useItemFeature } from './ItemFeatureContext';

interface AsyncState<T> {
  readonly value: T;
  readonly loading: boolean;
  readonly error: unknown;
}

export function useDebouncedItemValue<T>(value: T, milliseconds: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), milliseconds);
    return () => window.clearTimeout(timer);
  }, [milliseconds, value]);
  return debounced;
}

const EMPTY_ITEMS: ListItemsSnapshot = Object.freeze({
  items: Object.freeze([]),
  fromCache: false,
  hasPendingWrites: false,
});

export function useListItems(listId: string) {
  const { repository } = useItemFeature();
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<AsyncState<ListItemsSnapshot>>({
    value: EMPTY_ITEMS,
    loading: true,
    error: null,
  });

  useEffect(
    () =>
      repository.watchItems(
        { listId, includeDeleted: true },
        {
          next: (value) => setState({ value, loading: false, error: null }),
          error: (error) => setState((current) => ({ ...current, loading: false, error })),
        },
      ),
    [listId, repository, retryKey],
  );

  return {
    ...state,
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}

const EMPTY_GLOBAL: GlobalCatalogCollectionSnapshot = Object.freeze({
  data: Object.freeze([]),
  fromCache: false,
  hasPendingWrites: false,
});

const EMPTY_PERSONAL: PersonalCatalogItemsSnapshot = Object.freeze({
  items: Object.freeze([]),
  hasMore: false,
  fromCache: false,
  hasPendingWrites: false,
});

const EMPTY_USAGE: CatalogUsageSnapshot = Object.freeze({
  signals: Object.freeze([]),
  fromCache: false,
  hasPendingWrites: false,
});

export function useQuickAddCatalog(query: string, limit = 20) {
  const { actorUid, globalCatalogRepository, personalCatalogRepository, usageRepository } =
    useItemFeature();
  const repositoryTerm = getCatalogRepositorySearchTerm(query);
  const [global, setGlobal] = useState<AsyncState<GlobalCatalogCollectionSnapshot>>({
    value: EMPTY_GLOBAL,
    loading: true,
    error: null,
  });
  const [personal, setPersonal] = useState<AsyncState<PersonalCatalogItemsSnapshot>>({
    value: EMPTY_PERSONAL,
    loading: true,
    error: null,
  });
  const [usage, setUsage] = useState<AsyncState<CatalogUsageSnapshot>>({
    value: EMPTY_USAGE,
    loading: usageRepository !== undefined,
    error: null,
  });

  useEffect(
    () =>
      globalCatalogRepository.subscribeToSearch(
        repositoryTerm,
        {
          next: (value) => setGlobal({ value, loading: false, error: null }),
          error: (error) => setGlobal((current) => ({ ...current, loading: false, error })),
        },
        { limit },
      ),
    [globalCatalogRepository, limit, repositoryTerm],
  );

  useEffect(
    () =>
      personalCatalogRepository.watchItems(
        { actorUid, archived: false, pageSize: limit, searchTerm: repositoryTerm },
        {
          next: (value) => setPersonal({ value, loading: false, error: null }),
          error: (error) => setPersonal((current) => ({ ...current, loading: false, error })),
        },
      ),
    [actorUid, limit, personalCatalogRepository, repositoryTerm],
  );

  useEffect(() => {
    if (usageRepository === undefined) {
      return undefined;
    }
    return usageRepository.watchUsage(actorUid, {
      next: (value) => setUsage({ value, loading: false, error: null }),
      error: (error) => setUsage((current) => ({ ...current, loading: false, error })),
    });
  }, [actorUid, usageRepository]);

  const catalog = useMemo(
    () =>
      [...personal.value.items, ...global.value.data]
        .filter((item) => item.deletedAt == null && !item.archived)
        .filter((item) => catalogItemMatchesQuery(item, query)),
    [global.value.data, personal.value.items, query],
  );
  const favorites = useMemo(
    () => catalog.filter((item) => item.source === 'personal' && item.favorite === true),
    [catalog],
  );
  const frequent = useMemo(
    () =>
      deriveFrequentCatalogItems(
        catalog,
        usageRepository === undefined ? EMPTY_USAGE.signals : usage.value.signals,
        5,
      ),
    [catalog, usage.value.signals, usageRepository],
  );

  return {
    items: catalog,
    favorites,
    frequent,
    loading: global.loading || personal.loading,
    error: global.error ?? personal.error ?? (usageRepository === undefined ? null : usage.error),
    fromCache: global.value.fromCache || personal.value.fromCache,
    hasPendingWrites: global.value.hasPendingWrites || personal.value.hasPendingWrites,
  };
}

const EMPTY_REFERENCE_DATA: ItemReferenceData = Object.freeze({
  categories: Object.freeze([]),
  personalCategories: Object.freeze([]),
  personalUnits: Object.freeze([]),
  personalTags: Object.freeze([]),
  fromCache: false,
  hasPendingWrites: false,
});

function mergeCategories(
  globalCategories: readonly Category[],
  personalCategories: readonly Category[],
): readonly Category[] {
  const byQualifiedId = new Map<string, Category>();
  for (const category of [...personalCategories, ...globalCategories]) {
    if (category.archived || category.deletedAt != null || category.kind !== 'item') continue;
    byQualifiedId.set(`${category.source}:${category.id}`, category);
  }
  return [...byQualifiedId.values()].sort((left, right) =>
    left.normalizedName.localeCompare(right.normalizedName, 'pt-BR'),
  );
}

export function useItemReferenceData() {
  const { actorUid, globalCatalogRepository, personalCatalogRepository } = useItemFeature();
  const [retryKey, setRetryKey] = useState(0);
  const [globalCategories, setGlobalCategories] = useState<AsyncState<readonly Category[]>>({
    value: [],
    loading: true,
    error: null,
  });
  const [personal, setPersonal] = useState<AsyncState<CatalogReferenceDataSnapshot>>({
    value: {
      data: { personalCategories: [], personalUnits: [], personalTags: [] },
      fromCache: false,
      hasPendingWrites: false,
    },
    loading: true,
    error: null,
  });

  useEffect(() => {
    let active = true;
    void globalCatalogRepository.listCategories('item').then(
      (categories) => {
        if (active) setGlobalCategories({ value: categories, loading: false, error: null });
      },
      (error: unknown) => {
        if (active) setGlobalCategories((current) => ({ ...current, loading: false, error }));
      },
    );
    return () => {
      active = false;
    };
  }, [globalCatalogRepository, retryKey]);

  useEffect(
    () =>
      personalCatalogRepository.watchReferenceData(actorUid, {
        next: (value) => setPersonal({ value, loading: false, error: null }),
        error: (error) => setPersonal((current) => ({ ...current, loading: false, error })),
      }),
    [actorUid, personalCatalogRepository, retryKey],
  );

  const value = useMemo<ItemReferenceData>(
    () => ({
      categories: mergeCategories(globalCategories.value, personal.value.data.personalCategories),
      personalCategories: personal.value.data.personalCategories,
      personalUnits: personal.value.data.personalUnits,
      personalTags: personal.value.data.personalTags,
      fromCache: personal.value.fromCache,
      hasPendingWrites: personal.value.hasPendingWrites,
    }),
    [globalCategories.value, personal.value],
  );

  return {
    value: globalCategories.loading || personal.loading ? EMPTY_REFERENCE_DATA : value,
    loading: globalCategories.loading || personal.loading,
    error: globalCategories.error ?? personal.error,
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}

export function nextItemSortOrder(items: readonly ListItem[]): number {
  return Math.max(0, ...items.map((item) => item.sortOrder ?? 0)) + 1_024;
}

export function catalogItemById(
  items: readonly CatalogItem[],
  source: CatalogItem['source'],
  id: string,
): CatalogItem | undefined {
  return items.find((item) => item.source === source && item.id === id);
}

export function aggregateUsageSignals(signals: readonly CatalogUsageSignal[]) {
  return signals.reduce((total, signal) => total + signal.occurrenceCount, 0);
}
