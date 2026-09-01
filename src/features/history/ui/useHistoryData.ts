import { useCallback, useEffect, useMemo, useState } from 'react';

import type { PriceRecord, PurchaseHistoryRecord } from '@/shared/types';
import { normalizeSearchText } from '@/shared/utils';

import {
  DEFAULT_HISTORY_PAGE_SIZE,
  listPriceHistory,
  listPurchaseHistory,
  listPurchaseHistoryItems,
} from '../application';
import type { HistoryPageCursor, PurchaseItemCursor } from '../domain';
import { useHistoryFeature } from './HistoryFeatureContext';

interface HistoryCollectionState<T> {
  readonly values: readonly T[];
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly error: unknown;
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
  readonly hasMore: boolean;
  readonly loadMore: () => Promise<void>;
  readonly retry: () => void;
}

interface PurchaseState {
  readonly requestKey: string;
  readonly values: readonly PurchaseHistoryRecord[];
  readonly cursor: HistoryPageCursor | null;
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly error: unknown;
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

interface PriceState {
  readonly requestKey: string;
  readonly values: readonly PriceRecord[];
  readonly cursor: HistoryPageCursor | null;
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly error: unknown;
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

interface PurchaseItemsState {
  readonly requestKey: string;
  readonly values: readonly PriceRecord[];
  readonly cursor: PurchaseItemCursor | null;
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly error: unknown;
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

function mergeByDocumentIdentity<T extends { readonly id: string; readonly listId: string }>(
  current: readonly T[],
  next: readonly T[],
): readonly T[] {
  const values = new Map(current.map((value) => [`${value.listId}:${value.id}`, value]));
  for (const value of next) values.set(`${value.listId}:${value.id}`, value);
  return [...values.values()];
}

function emptyPurchaseState(requestKey: string): PurchaseState {
  return {
    requestKey,
    values: [],
    cursor: null,
    loading: true,
    loadingMore: false,
    error: null,
    fromCache: false,
    hasPendingWrites: false,
  };
}

function emptyPriceState(requestKey: string): PriceState {
  return {
    requestKey,
    values: [],
    cursor: null,
    loading: true,
    loadingMore: false,
    error: null,
    fromCache: false,
    hasPendingWrites: false,
  };
}

function emptyPurchaseItemsState(requestKey: string, loading: boolean): PurchaseItemsState {
  return {
    requestKey,
    values: [],
    cursor: null,
    loading,
    loadingMore: false,
    error: null,
    fromCache: false,
    hasPendingWrites: false,
  };
}

export function usePurchaseHistory(
  pageSize = DEFAULT_HISTORY_PAGE_SIZE,
): HistoryCollectionState<PurchaseHistoryRecord> {
  const { actorUid, repository } = useHistoryFeature();
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${actorUid}:${pageSize}:${attempt}`;
  const [state, setState] = useState<PurchaseState>(() => emptyPurchaseState(requestKey));
  const effective = state.requestKey === requestKey ? state : emptyPurchaseState(requestKey);

  useEffect(() => {
    let active = true;
    void listPurchaseHistory(repository, { actorUid, pageSize }).then(
      (page) => {
        if (!active) return;
        setState({
          requestKey,
          values: page.purchases,
          cursor: page.nextCursor,
          loading: false,
          loadingMore: false,
          error: null,
          fromCache: page.fromCache,
          hasPendingWrites: page.hasPendingWrites,
        });
      },
      (error: unknown) => {
        if (!active) return;
        setState({ ...emptyPurchaseState(requestKey), loading: false, error });
      },
    );
    return () => {
      active = false;
    };
  }, [actorUid, pageSize, repository, requestKey]);

  const loadMore = useCallback(async () => {
    const cursor = effective.cursor;
    if (cursor === null || effective.loading || effective.loadingMore) return;
    setState((current) =>
      current.requestKey === requestKey ? { ...current, loadingMore: true, error: null } : current,
    );
    try {
      const page = await listPurchaseHistory(repository, { actorUid, pageSize, cursor });
      setState((current) =>
        current.requestKey === requestKey
          ? {
              ...current,
              values: mergeByDocumentIdentity(current.values, page.purchases),
              cursor: page.nextCursor,
              loadingMore: false,
              fromCache: current.fromCache || page.fromCache,
              hasPendingWrites: current.hasPendingWrites || page.hasPendingWrites,
            }
          : current,
      );
    } catch (error: unknown) {
      setState((current) =>
        current.requestKey === requestKey ? { ...current, loadingMore: false, error } : current,
      );
    }
  }, [
    actorUid,
    effective.cursor,
    effective.loading,
    effective.loadingMore,
    pageSize,
    repository,
    requestKey,
  ]);

  return {
    values: effective.values,
    loading: effective.loading,
    loadingMore: effective.loadingMore,
    error: effective.error,
    fromCache: effective.fromCache,
    hasPendingWrites: effective.hasPendingWrites,
    hasMore: effective.cursor !== null,
    loadMore,
    retry: useCallback(() => setAttempt((current) => current + 1), []),
  };
}

export interface PriceHistoryQuery {
  readonly searchTerm?: string;
  readonly productKey?: string;
}

export function usePriceHistory(
  query: PriceHistoryQuery,
  pageSize = DEFAULT_HISTORY_PAGE_SIZE,
): HistoryCollectionState<PriceRecord> {
  const { actorUid, repository } = useHistoryFeature();
  const [attempt, setAttempt] = useState(0);
  const searchTerm = normalizeSearchText(query.searchTerm ?? '');
  const productKey = query.productKey?.trim();
  const requestKey = `${actorUid}:${pageSize}:${searchTerm}:${productKey ?? ''}:${attempt}`;
  const [state, setState] = useState<PriceState>(() => emptyPriceState(requestKey));
  const effective = state.requestKey === requestKey ? state : emptyPriceState(requestKey);

  useEffect(() => {
    let active = true;
    void listPriceHistory(repository, {
      actorUid,
      pageSize,
      searchTerm,
      productKey,
    }).then(
      (page) => {
        if (!active) return;
        setState({
          requestKey,
          values: page.records,
          cursor: page.nextCursor,
          loading: false,
          loadingMore: false,
          error: null,
          fromCache: page.fromCache,
          hasPendingWrites: page.hasPendingWrites,
        });
      },
      (error: unknown) => {
        if (!active) return;
        setState({ ...emptyPriceState(requestKey), loading: false, error });
      },
    );
    return () => {
      active = false;
    };
  }, [actorUid, pageSize, productKey, repository, requestKey, searchTerm]);

  const loadMore = useCallback(async () => {
    const cursor = effective.cursor;
    if (cursor === null || effective.loading || effective.loadingMore) return;
    setState((current) =>
      current.requestKey === requestKey ? { ...current, loadingMore: true, error: null } : current,
    );
    try {
      const page = await listPriceHistory(repository, {
        actorUid,
        pageSize,
        cursor,
        searchTerm,
        productKey,
      });
      setState((current) =>
        current.requestKey === requestKey
          ? {
              ...current,
              values: mergeByDocumentIdentity(current.values, page.records),
              cursor: page.nextCursor,
              loadingMore: false,
              fromCache: current.fromCache || page.fromCache,
              hasPendingWrites: current.hasPendingWrites || page.hasPendingWrites,
            }
          : current,
      );
    } catch (error: unknown) {
      setState((current) =>
        current.requestKey === requestKey ? { ...current, loadingMore: false, error } : current,
      );
    }
  }, [
    actorUid,
    effective.cursor,
    effective.loading,
    effective.loadingMore,
    pageSize,
    productKey,
    repository,
    requestKey,
    searchTerm,
  ]);

  return {
    values: effective.values,
    loading: effective.loading,
    loadingMore: effective.loadingMore,
    error: effective.error,
    fromCache: effective.fromCache,
    hasPendingWrites: effective.hasPendingWrites,
    hasMore: effective.cursor !== null,
    loadMore,
    retry: useCallback(() => setAttempt((current) => current + 1), []),
  };
}

export function usePurchaseHistoryItems(
  listId: string | null,
  purchaseSessionId: string | null,
  pageSize = DEFAULT_HISTORY_PAGE_SIZE,
): HistoryCollectionState<PriceRecord> {
  const { actorUid, repository } = useHistoryFeature();
  const [attempt, setAttempt] = useState(0);
  const enabled = listId !== null && purchaseSessionId !== null;
  const requestKey = `${actorUid}:${listId ?? ''}:${purchaseSessionId ?? ''}:${pageSize}:${attempt}`;
  const [state, setState] = useState<PurchaseItemsState>(() =>
    emptyPurchaseItemsState(requestKey, enabled),
  );
  const effective = useMemo(
    () => (state.requestKey === requestKey ? state : emptyPurchaseItemsState(requestKey, enabled)),
    [enabled, requestKey, state],
  );

  useEffect(() => {
    if (listId === null || purchaseSessionId === null) return undefined;
    let active = true;
    void listPurchaseHistoryItems(repository, {
      actorUid,
      listId,
      purchaseSessionId,
      pageSize,
    }).then(
      (page) => {
        if (!active) return;
        setState({
          requestKey,
          values: page.records,
          cursor: page.nextCursor,
          loading: false,
          loadingMore: false,
          error: null,
          fromCache: page.fromCache,
          hasPendingWrites: page.hasPendingWrites,
        });
      },
      (error: unknown) => {
        if (!active) return;
        setState({ ...emptyPurchaseItemsState(requestKey, false), error });
      },
    );
    return () => {
      active = false;
    };
  }, [actorUid, listId, pageSize, purchaseSessionId, repository, requestKey]);

  const loadMore = useCallback(async () => {
    const cursor = effective.cursor;
    if (
      listId === null ||
      purchaseSessionId === null ||
      cursor === null ||
      effective.loading ||
      effective.loadingMore
    ) {
      return;
    }
    setState((current) =>
      current.requestKey === requestKey ? { ...current, loadingMore: true, error: null } : current,
    );
    try {
      const page = await listPurchaseHistoryItems(repository, {
        actorUid,
        listId,
        purchaseSessionId,
        pageSize,
        cursor,
      });
      setState((current) =>
        current.requestKey === requestKey
          ? {
              ...current,
              values: mergeByDocumentIdentity(current.values, page.records),
              cursor: page.nextCursor,
              loadingMore: false,
              fromCache: current.fromCache || page.fromCache,
              hasPendingWrites: current.hasPendingWrites || page.hasPendingWrites,
            }
          : current,
      );
    } catch (error: unknown) {
      setState((current) =>
        current.requestKey === requestKey ? { ...current, loadingMore: false, error } : current,
      );
    }
  }, [
    actorUid,
    effective.cursor,
    effective.loading,
    effective.loadingMore,
    listId,
    pageSize,
    purchaseSessionId,
    repository,
    requestKey,
  ]);

  return {
    values: effective.values,
    loading: effective.loading,
    loadingMore: effective.loadingMore,
    error: effective.error,
    fromCache: effective.fromCache,
    hasPendingWrites: effective.hasPendingWrites,
    hasMore: effective.cursor !== null,
    loadMore,
    retry: useCallback(() => setAttempt((current) => current + 1), []),
  };
}
