import { useCallback, useEffect, useState } from 'react';

import { normalizeSearchText } from '@/shared/utils';

import {
  continueGlobalSearch,
  DEFAULT_SEARCH_PAGE_SIZE,
  MIN_SEARCH_QUERY_LENGTH,
  startGlobalSearch,
} from '../application';
import type {
  ContinuedSearchPage,
  GlobalSearchPage,
  SearchContinuation,
  SearchSection,
} from '../domain';
import { useSearchFeature } from './SearchFeatureContext';

interface RequestState {
  readonly query: string;
  readonly retryKey: number;
  readonly page: GlobalSearchPage | null;
  readonly error: unknown;
}

export interface GlobalSearchState {
  readonly normalizedQuery: string;
  readonly page: GlobalSearchPage | null;
  readonly loading: boolean;
  readonly loadingSection: SearchSection | null;
  readonly error: unknown;
  readonly canSearch: boolean;
  readonly retry: () => void;
  readonly loadMore: (section: SearchSection) => void;
}

function resultKey(result: {
  readonly type: string;
  readonly id: string;
  readonly listId?: string;
}) {
  return `${result.type}:${result.listId ?? ''}:${result.id}`;
}

function appendUnique<TResult extends { readonly type: string; readonly id: string }>(
  current: readonly TResult[],
  additions: readonly TResult[],
): readonly TResult[] {
  const seen = new Set(current.map(resultKey));
  return [...current, ...additions.filter((result) => !seen.has(resultKey(result)))];
}

function mergeContinuation(
  current: GlobalSearchPage,
  continuation: ContinuedSearchPage,
): GlobalSearchPage {
  switch (continuation.section) {
    case 'lists': {
      const lists = {
        ...continuation.page,
        results: appendUnique(current.lists.results, continuation.page.results),
      };
      return {
        ...current,
        lists,
        fromCache: lists.fromCache || current.catalog.fromCache || current.history.fromCache,
        hasPendingWrites:
          lists.hasPendingWrites ||
          current.catalog.hasPendingWrites ||
          current.history.hasPendingWrites,
      };
    }
    case 'catalog': {
      const catalog = {
        ...continuation.page,
        results: appendUnique(current.catalog.results, continuation.page.results),
      };
      return {
        ...current,
        catalog,
        fromCache: current.lists.fromCache || catalog.fromCache || current.history.fromCache,
        hasPendingWrites:
          current.lists.hasPendingWrites ||
          catalog.hasPendingWrites ||
          current.history.hasPendingWrites,
      };
    }
    case 'history': {
      const history = {
        ...continuation.page,
        results: appendUnique(current.history.results, continuation.page.results),
      };
      return {
        ...current,
        history,
        fromCache: current.lists.fromCache || current.catalog.fromCache || history.fromCache,
        hasPendingWrites:
          current.lists.hasPendingWrites ||
          current.catalog.hasPendingWrites ||
          history.hasPendingWrites,
      };
    }
  }
}

function continuationFor(
  page: GlobalSearchPage,
  section: SearchSection,
): SearchContinuation | null {
  switch (section) {
    case 'lists':
      return page.lists.nextCursor === null ? null : { section, cursor: page.lists.nextCursor };
    case 'catalog':
      return page.catalog.nextCursor === null ? null : { section, cursor: page.catalog.nextCursor };
    case 'history':
      return page.history.nextCursor === null ? null : { section, cursor: page.history.nextCursor };
  }
}

export function useDebouncedSearchQuery(value: string, delayMilliseconds: number): string {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedValue(value), delayMilliseconds);
    return () => window.clearTimeout(timeout);
  }, [delayMilliseconds, value]);
  return debouncedValue;
}

export function useGlobalSearch(
  query: string,
  pageSize = DEFAULT_SEARCH_PAGE_SIZE,
): GlobalSearchState {
  const { actorUid, service } = useSearchFeature();
  const normalizedQuery = normalizeSearchText(query);
  const canSearch = normalizedQuery.length >= MIN_SEARCH_QUERY_LENGTH;
  const [retryKey, setRetryKey] = useState(0);
  const [loadingSection, setLoadingSection] = useState<SearchSection | null>(null);
  const [state, setState] = useState<RequestState>({
    query: '',
    retryKey: 0,
    page: null,
    error: null,
  });

  useEffect(() => {
    if (!canSearch) return undefined;
    let active = true;
    void startGlobalSearch(service, { actorUid, query: normalizedQuery, pageSize }).then(
      (page) => {
        if (active) setState({ query: normalizedQuery, retryKey, page, error: null });
      },
      (error: unknown) => {
        if (active) setState({ query: normalizedQuery, retryKey, page: null, error });
      },
    );
    return () => {
      active = false;
    };
  }, [actorUid, canSearch, normalizedQuery, pageSize, retryKey, service]);

  const loadMore = useCallback(
    (section: SearchSection) => {
      if (state.page === null || state.query !== normalizedQuery || loadingSection !== null) return;
      const continuation = continuationFor(state.page, section);
      if (continuation === null) return;
      const requestedQuery = normalizedQuery;
      setLoadingSection(section);
      void continueGlobalSearch(service, {
        actorUid,
        query: requestedQuery,
        pageSize,
        continuation,
      })
        .then((continuedPage) => {
          setState((current) =>
            current.page !== null && current.query === requestedQuery
              ? { ...current, page: mergeContinuation(current.page, continuedPage), error: null }
              : current,
          );
        })
        .catch((error: unknown) => {
          setState((current) =>
            current.query === requestedQuery ? { ...current, error } : current,
          );
        })
        .finally(() => setLoadingSection(null));
    },
    [actorUid, loadingSection, normalizedQuery, pageSize, service, state.page, state.query],
  );

  const waitingForRequest =
    canSearch && (state.query !== normalizedQuery || state.retryKey !== retryKey);
  return {
    normalizedQuery,
    page: canSearch && state.query === normalizedQuery ? state.page : null,
    loading: waitingForRequest,
    loadingSection,
    error: canSearch && state.query === normalizedQuery ? state.error : null,
    canSearch,
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
    loadMore,
  };
}
