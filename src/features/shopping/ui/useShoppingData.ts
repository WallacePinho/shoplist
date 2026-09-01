import { useCallback, useEffect, useReducer } from 'react';

import type {
  ActivePurchaseSessionSnapshot,
  PurchaseSessionRecordsSnapshot,
  ShoppingItemsSnapshot,
} from '../domain';
import type { StoresSnapshot } from '../application';
import { useShoppingFeature } from './ShoppingFeatureContext';

interface SubscriptionState<T> {
  readonly value: T;
  readonly loading: boolean;
  readonly error: unknown;
  readonly revision: number;
}

type SubscriptionAction<T> =
  | { readonly type: 'value'; readonly value: T }
  | { readonly type: 'error'; readonly error: unknown }
  | { readonly type: 'retry' };

function reducer<T>(
  state: SubscriptionState<T>,
  action: SubscriptionAction<T>,
): SubscriptionState<T> {
  if (action.type === 'value') {
    return { value: action.value, loading: false, error: null, revision: state.revision };
  }
  if (action.type === 'error') {
    return { ...state, loading: false, error: action.error };
  }
  return { ...state, loading: true, error: null, revision: state.revision + 1 };
}

function useSubscription<T>(
  initialValue: T,
  subscribe: (handlers: {
    readonly next: (value: T) => void;
    readonly error: (error: unknown) => void;
  }) => () => void,
) {
  const [state, dispatch] = useReducer(reducer<T>, {
    value: initialValue,
    loading: true,
    error: null,
    revision: 0,
  });
  useEffect(
    () =>
      subscribe({
        next: (value) => dispatch({ type: 'value', value }),
        error: (error) => dispatch({ type: 'error', error }),
      }),
    [state.revision, subscribe],
  );
  return { ...state, retry: () => dispatch({ type: 'retry' }) };
}

const emptyStores: StoresSnapshot = {
  stores: [],
  fromCache: false,
  hasPendingWrites: false,
};

const emptyItems: ShoppingItemsSnapshot = {
  items: [],
  fromCache: false,
  hasPendingWrites: false,
};

const emptySession: ActivePurchaseSessionSnapshot = {
  session: null,
  fromCache: false,
  hasPendingWrites: false,
};

const emptyRecords: PurchaseSessionRecordsSnapshot = {
  records: [],
  fromCache: false,
  hasPendingWrites: false,
};

export function useStores() {
  const { actorUid, repository } = useShoppingFeature();
  const subscribe = useCallback(
    (observer: Parameters<typeof repository.watchStores>[1]) =>
      repository.watchStores(actorUid, observer),
    [actorUid, repository],
  );
  return useSubscription(emptyStores, subscribe);
}

export function useShoppingItems(listId: string) {
  const { repository } = useShoppingFeature();
  const subscribe = useCallback(
    (observer: Parameters<typeof repository.watchShoppingItems>[1]) =>
      repository.watchShoppingItems(listId, observer),
    [listId, repository],
  );
  return useSubscription(emptyItems, subscribe);
}

export function useActivePurchaseSession(listId: string) {
  const { repository } = useShoppingFeature();
  const subscribe = useCallback(
    (observer: Parameters<typeof repository.watchActiveSession>[1]) =>
      repository.watchActiveSession(listId, observer),
    [listId, repository],
  );
  return useSubscription(emptySession, subscribe);
}

export function usePurchaseSessionRecords(listId: string, sessionId: string | null) {
  const { repository } = useShoppingFeature();
  const subscribe = useCallback(
    (observer: Parameters<typeof repository.watchSessionRecords>[2]) => {
      if (sessionId === null) {
        observer.next(emptyRecords);
        return () => undefined;
      }
      return repository.watchSessionRecords(listId, sessionId, observer);
    },
    [listId, repository, sessionId],
  );
  return useSubscription(emptyRecords, subscribe);
}
