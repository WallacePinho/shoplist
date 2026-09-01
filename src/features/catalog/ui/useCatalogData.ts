import { useCallback, useEffect, useMemo, useState } from 'react';

import type { CatalogItem } from '@/shared/types';

import type {
  CatalogReferenceDataSnapshot,
  CatalogUsageSnapshot,
  GlobalCatalogCollectionSnapshot,
  PersonalCatalogItemsSnapshot,
} from '../application';
import {
  EMPTY_CATALOG_REFERENCE_DATA,
  EMPTY_PERSONAL_CATALOG_REFERENCE_DATA,
  getCatalogRepositorySearchTerm,
  type CatalogReferenceData,
  type CatalogUsageSignal,
} from '../domain';
import { useCatalogFeature } from './CatalogFeatureContext';

interface SubscriptionState<T> {
  readonly value: T;
  readonly loading: boolean;
  readonly error: unknown;
}

const EMPTY_GLOBAL_SNAPSHOT: GlobalCatalogCollectionSnapshot = Object.freeze({
  data: Object.freeze([]),
  fromCache: false,
  hasPendingWrites: false,
});

const EMPTY_PERSONAL_SNAPSHOT: PersonalCatalogItemsSnapshot = Object.freeze({
  items: Object.freeze([]),
  hasMore: false,
  fromCache: false,
  hasPendingWrites: false,
});

const EMPTY_USAGE_SNAPSHOT: CatalogUsageSnapshot = Object.freeze({
  signals: Object.freeze([]),
  fromCache: false,
  hasPendingWrites: false,
});

const MAX_CATALOG_PAGE_SIZE = 200;

export function useDebouncedValue<T>(value: T, delayMilliseconds: number): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedValue(value), delayMilliseconds);
    return () => window.clearTimeout(timeout);
  }, [delayMilliseconds, value]);

  return debouncedValue;
}

export interface CatalogCollectionState {
  readonly items: readonly CatalogItem[];
  readonly personalItems: readonly CatalogItem[];
  readonly loading: boolean;
  readonly error: unknown;
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
  readonly hasMore: boolean;
  readonly loadMore: () => void;
  readonly retry: () => void;
}

export function useCatalogCollection(
  query: string,
  archived: boolean,
  initialPageSize = 30,
): CatalogCollectionState {
  const { actorUid, globalRepository, personalRepository } = useCatalogFeature();
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [retryKey, setRetryKey] = useState(0);
  const repositoryTerm = getCatalogRepositorySearchTerm(query);
  const [globalState, setGlobalState] = useState<
    SubscriptionState<GlobalCatalogCollectionSnapshot>
  >({
    value: EMPTY_GLOBAL_SNAPSHOT,
    loading: !archived,
    error: null,
  });
  const [personalState, setPersonalState] = useState<
    SubscriptionState<PersonalCatalogItemsSnapshot>
  >({ value: EMPTY_PERSONAL_SNAPSHOT, loading: true, error: null });

  useEffect(() => {
    return personalRepository.watchItems(
      { actorUid, archived, pageSize, searchTerm: repositoryTerm },
      {
        next: (value) => setPersonalState({ value, loading: false, error: null }),
        error: (error) => setPersonalState((current) => ({ ...current, loading: false, error })),
      },
    );
  }, [actorUid, archived, pageSize, personalRepository, repositoryTerm, retryKey]);

  useEffect(() => {
    if (archived) return undefined;
    return globalRepository.subscribeToSearch(
      repositoryTerm,
      {
        next: (value) => setGlobalState({ value, loading: false, error: null }),
        error: (error) => setGlobalState((current) => ({ ...current, loading: false, error })),
      },
      { limit: Math.min(pageSize, 100) },
    );
  }, [archived, globalRepository, pageSize, repositoryTerm, retryKey]);

  const effectiveGlobalState = archived
    ? { value: EMPTY_GLOBAL_SNAPSHOT, loading: false, error: null }
    : globalState;

  const items = useMemo(
    () => [...personalState.value.items, ...effectiveGlobalState.value.data],
    [effectiveGlobalState.value.data, personalState.value.items],
  );

  return {
    items,
    personalItems: personalState.value.items,
    loading: effectiveGlobalState.loading || personalState.loading,
    error: personalState.error ?? effectiveGlobalState.error,
    fromCache: personalState.value.fromCache || effectiveGlobalState.value.fromCache,
    hasPendingWrites:
      personalState.value.hasPendingWrites || effectiveGlobalState.value.hasPendingWrites,
    hasMore: personalState.value.hasMore,
    loadMore: useCallback(
      () => setPageSize((current) => Math.min(current + initialPageSize, MAX_CATALOG_PAGE_SIZE)),
      [initialPageSize],
    ),
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}

export function usePersonalCatalogTrash(initialPageSize = 30): CatalogCollectionState {
  const { actorUid, personalRepository } = useCatalogFeature();
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<SubscriptionState<PersonalCatalogItemsSnapshot>>({
    value: EMPTY_PERSONAL_SNAPSHOT,
    loading: true,
    error: null,
  });

  useEffect(
    () =>
      personalRepository.watchDeletedItems(
        { actorUid, pageSize },
        {
          next: (value) => setState({ value, loading: false, error: null }),
          error: (error) => setState((current) => ({ ...current, loading: false, error })),
        },
      ),
    [actorUid, pageSize, personalRepository, retryKey],
  );

  return {
    items: state.value.items,
    personalItems: state.value.items,
    loading: state.loading,
    error: state.error,
    fromCache: state.value.fromCache,
    hasPendingWrites: state.value.hasPendingWrites,
    hasMore: state.value.hasMore,
    loadMore: useCallback(
      () => setPageSize((current) => Math.min(current + initialPageSize, MAX_CATALOG_PAGE_SIZE)),
      [initialPageSize],
    ),
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}

export interface CatalogReferenceDataState extends SubscriptionState<CatalogReferenceData> {
  readonly retry: () => void;
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export function useCatalogReferenceData(): CatalogReferenceDataState {
  const { actorUid, globalRepository, personalRepository } = useCatalogFeature();
  const [retryKey, setRetryKey] = useState(0);
  const [globalCategories, setGlobalCategories] = useState<
    SubscriptionState<CatalogReferenceData['globalCategories']>
  >({ value: EMPTY_CATALOG_REFERENCE_DATA.globalCategories, loading: true, error: null });
  const [personal, setPersonal] = useState<SubscriptionState<CatalogReferenceDataSnapshot>>({
    value: {
      data: EMPTY_PERSONAL_CATALOG_REFERENCE_DATA,
      fromCache: false,
      hasPendingWrites: false,
    },
    loading: true,
    error: null,
  });

  useEffect(() => {
    let active = true;
    void globalRepository.listCategories('item').then(
      (value) => {
        if (active) setGlobalCategories({ value, loading: false, error: null });
      },
      (error: unknown) => {
        if (active) {
          setGlobalCategories((current) => ({ ...current, loading: false, error }));
        }
      },
    );
    return () => {
      active = false;
    };
  }, [globalRepository, retryKey]);

  useEffect(() => {
    return personalRepository.watchReferenceData(actorUid, {
      next: (value) => setPersonal({ value, loading: false, error: null }),
      error: (error) => setPersonal((current) => ({ ...current, loading: false, error })),
    });
  }, [actorUid, personalRepository, retryKey]);

  return {
    value: {
      globalCategories: globalCategories.value,
      ...personal.value.data,
    },
    loading: globalCategories.loading || personal.loading,
    error: globalCategories.error ?? personal.error,
    fromCache: personal.value.fromCache,
    hasPendingWrites: personal.value.hasPendingWrites,
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}

export interface CatalogUsageState extends SubscriptionState<readonly CatalogUsageSignal[]> {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
  readonly retry: () => void;
}

export function useCatalogUsage(): CatalogUsageState {
  const { actorUid, usageRepository } = useCatalogFeature();
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<SubscriptionState<CatalogUsageSnapshot>>({
    value: EMPTY_USAGE_SNAPSHOT,
    loading: true,
    error: null,
  });

  useEffect(() => {
    return usageRepository.watchUsage(actorUid, {
      next: (value) => setState({ value, loading: false, error: null }),
      error: (error) => setState((current) => ({ ...current, loading: false, error })),
    });
  }, [actorUid, retryKey, usageRepository]);

  return {
    value: state.value.signals,
    loading: state.loading,
    error: state.error,
    fromCache: state.value.fromCache,
    hasPendingWrites: state.value.hasPendingWrites,
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}
