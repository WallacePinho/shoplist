import { useCallback, useEffect, useState } from 'react';

import type { Category, ListTemplate } from '@/shared/types';
import { useSyncSource } from '@/features/sync';

import type { ListCategoriesSnapshot, ListCollectionSnapshot } from '../application';
import type { ListSummary } from '../domain';
import { useListFeature } from './ListFeatureContext';

interface AsyncSubscriptionState<T> {
  readonly value: T;
  readonly loading: boolean;
  readonly error: unknown;
}

const EMPTY_COLLECTION_SNAPSHOT: ListCollectionSnapshot = Object.freeze({
  lists: Object.freeze([]),
  hasMore: false,
  fromCache: false,
  hasPendingWrites: false,
});

const EMPTY_CATEGORIES_SNAPSHOT: ListCategoriesSnapshot = Object.freeze({
  categories: Object.freeze([]),
  fromCache: false,
  hasPendingWrites: false,
});

export interface AccessibleListsState extends AsyncSubscriptionState<ListCollectionSnapshot> {
  readonly pageSize: number;
  readonly loadMore: () => void;
  readonly retry: () => void;
}

export function useAccessibleLists(initialPageSize = 25): AccessibleListsState {
  const { actorUid, repository } = useListFeature();
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<AsyncSubscriptionState<ListCollectionSnapshot>>({
    value: EMPTY_COLLECTION_SNAPSHOT,
    loading: true,
    error: null,
  });

  useEffect(() => {
    return repository.watchAccessibleLists(
      { actorUid, pageSize },
      {
        next: (value) => setState({ value, loading: false, error: null }),
        error: (error) => setState((current) => ({ ...current, loading: false, error })),
      },
    );
  }, [actorUid, pageSize, repository, retryKey]);

  useSyncSource('lists:accessible', state.value, !state.loading);

  return {
    ...state,
    pageSize,
    loadMore: useCallback(
      () => setPageSize((current) => current + initialPageSize),
      [initialPageSize],
    ),
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}

export interface ListState extends AsyncSubscriptionState<ListSummary | null> {
  readonly retry: () => void;
}

export function useList(listId: string): ListState {
  const { repository } = useListFeature();
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<AsyncSubscriptionState<ListSummary | null>>({
    value: null,
    loading: true,
    error: null,
  });

  useEffect(() => {
    return repository.watchList(listId, {
      next: (value) => setState({ value, loading: false, error: null }),
      error: (error) => setState((current) => ({ ...current, loading: false, error })),
    });
  }, [listId, repository, retryKey]);

  return {
    ...state,
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}

export interface TrashState extends AsyncSubscriptionState<ListCollectionSnapshot> {
  readonly retry: () => void;
}

export function useTrash(): TrashState {
  const { actorUid, repository } = useListFeature();
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<AsyncSubscriptionState<ListCollectionSnapshot>>({
    value: EMPTY_COLLECTION_SNAPSHOT,
    loading: true,
    error: null,
  });

  useEffect(() => {
    return repository.watchTrash(actorUid, {
      next: (value) => setState({ value, loading: false, error: null }),
      error: (error) => setState((current) => ({ ...current, loading: false, error })),
    });
  }, [actorUid, repository, retryKey]);

  useSyncSource('lists:trash', state.value, !state.loading);

  return {
    ...state,
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}

export interface ListCategoriesState extends AsyncSubscriptionState<readonly Category[]> {
  readonly retry: () => void;
}

export function useListCategories(): ListCategoriesState {
  const { actorUid, repository } = useListFeature();
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<AsyncSubscriptionState<readonly Category[]>>({
    value: EMPTY_CATEGORIES_SNAPSHOT.categories,
    loading: true,
    error: null,
  });

  useEffect(() => {
    return repository.watchListCategories(actorUid, {
      next: ({ categories }) => setState({ value: categories, loading: false, error: null }),
      error: (error) => setState((current) => ({ ...current, loading: false, error })),
    });
  }, [actorUid, repository, retryKey]);

  return {
    ...state,
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}

export interface ListTemplatesState extends AsyncSubscriptionState<readonly ListTemplate[]> {
  readonly retry: () => void;
}

export function useListTemplates(enabled = true): ListTemplatesState {
  const { actorUid, repository } = useListFeature();
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<AsyncSubscriptionState<readonly ListTemplate[]>>({
    value: [],
    loading: enabled,
    error: null,
  });

  useEffect(() => {
    let active = true;
    if (!enabled) {
      return () => {
        active = false;
      };
    }

    void repository.listTemplates(actorUid).then(
      (value) => {
        if (active) setState({ value, loading: false, error: null });
      },
      (error: unknown) => {
        if (active) setState((current) => ({ ...current, loading: false, error }));
      },
    );
    return () => {
      active = false;
    };
  }, [actorUid, enabled, repository, retryKey]);

  return {
    ...(enabled ? state : { value: [], loading: false, error: null }),
    retry: useCallback(() => {
      setState((current) => ({ ...current, loading: true, error: null }));
      setRetryKey((current) => current + 1);
    }, []),
  };
}
