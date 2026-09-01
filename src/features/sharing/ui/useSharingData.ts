import { useCallback, useEffect, useMemo, useState } from 'react';

import type { Invitation, ListActivity, ListMember } from '@/shared/types';

import type { ActivityCursor, ActivityPage } from '../domain';
import { useSharingFeature } from './SharingFeatureContext';

interface SubscriptionState<T> {
  readonly value: T;
  readonly loading: boolean;
  readonly error: unknown;
}

export interface MembersState extends SubscriptionState<readonly ListMember[]> {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
  readonly retry: () => void;
}

export function useMembers(listId: string): MembersState {
  const { actor, repository } = useSharingFeature();
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<MembersState>({
    value: [],
    loading: true,
    error: null,
    fromCache: false,
    hasPendingWrites: false,
    retry: () => undefined,
  });

  useEffect(
    () =>
      repository.watchMembers(listId, actor.uid, {
        next: ({ fromCache, hasPendingWrites, members }) =>
          setState((current) => ({
            ...current,
            value: members,
            loading: false,
            error: null,
            fromCache,
            hasPendingWrites,
          })),
        error: (error) => setState((current) => ({ ...current, loading: false, error })),
      }),
    [actor.uid, listId, repository, retryKey],
  );

  return {
    ...state,
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}

export interface InvitationsState extends SubscriptionState<readonly Invitation[]> {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
  readonly retry: () => void;
}

const EMPTY_INVITATIONS_STATE: Omit<InvitationsState, 'retry'> = {
  value: [] as readonly Invitation[],
  loading: true,
  error: null,
  fromCache: false,
  hasPendingWrites: false,
};

export function usePendingEmailInvitations(): InvitationsState {
  const { actor, repository } = useSharingFeature();
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<Omit<InvitationsState, 'retry'>>(EMPTY_INVITATIONS_STATE);

  useEffect(
    () =>
      repository.watchPendingEmailInvitations(actor, {
        next: ({ fromCache, hasPendingWrites, invitations }) =>
          setState({
            value: invitations,
            loading: false,
            error: null,
            fromCache,
            hasPendingWrites,
          }),
        error: (error) => setState((current) => ({ ...current, loading: false, error })),
      }),
    [actor, repository, retryKey],
  );

  return {
    ...state,
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}

export function useOutgoingInvitations(listId: string, enabled: boolean): InvitationsState {
  const { actor, repository } = useSharingFeature();
  const [retryKey, setRetryKey] = useState(0);
  const [state, setState] = useState<Omit<InvitationsState, 'retry'>>(EMPTY_INVITATIONS_STATE);

  useEffect(() => {
    if (!enabled) return undefined;
    return repository.watchOutgoingInvitations(listId, actor.uid, {
      next: ({ fromCache, hasPendingWrites, invitations }) =>
        setState({
          value: invitations,
          loading: false,
          error: null,
          fromCache,
          hasPendingWrites,
        }),
      error: (error) => setState((current) => ({ ...current, loading: false, error })),
    });
  }, [actor.uid, enabled, listId, repository, retryKey]);

  return {
    ...(enabled ? state : { ...EMPTY_INVITATIONS_STATE, loading: false }),
    retry: useCallback(() => setRetryKey((current) => current + 1), []),
  };
}

export interface ActivityFeedState extends SubscriptionState<readonly ListActivity[]> {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly loadMore: () => Promise<void>;
  readonly retry: () => void;
}

function mergeActivities(
  recent: readonly ListActivity[],
  older: readonly ListActivity[],
): readonly ListActivity[] {
  const byId = new Map<string, ListActivity>();
  for (const activity of [...recent, ...older]) byId.set(activity.id, activity);
  return [...byId.values()].sort(
    (left, right) =>
      right.createdAt.toMillis() - left.createdAt.toMillis() || right.id.localeCompare(left.id),
  );
}

export function useActivityFeed(listId: string, pageSize = 20): ActivityFeedState {
  const { actor, repository } = useSharingFeature();
  const [retryKey, setRetryKey] = useState(0);
  const [recentPage, setRecentPage] = useState<ActivityPage | null>(null);
  const [older, setOlder] = useState<readonly ListActivity[]>([]);
  const [olderCursor, setOlderCursor] = useState<ActivityCursor | null>(null);
  const [olderHasMore, setOlderHasMore] = useState<boolean | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(
    () =>
      repository.watchRecentActivity(listId, actor.uid, pageSize, {
        next: (page) => {
          setRecentPage(page);
          setError(null);
        },
        error: setError,
      }),
    [actor.uid, listId, pageSize, repository, retryKey],
  );

  const loadMore = useCallback(async () => {
    const cursor = olderCursor ?? recentPage?.nextCursor ?? null;
    if (cursor === null || loadingMore || !(olderHasMore ?? recentPage?.hasMore ?? false)) return;
    setLoadingMore(true);
    try {
      const page = await repository.loadOlderActivity(listId, actor.uid, cursor, pageSize);
      setOlder((current) => mergeActivities(current, page.activities));
      setOlderCursor(page.nextCursor);
      setOlderHasMore(page.hasMore);
      setError(null);
    } catch (nextError: unknown) {
      setError(nextError);
    } finally {
      setLoadingMore(false);
    }
  }, [actor.uid, listId, loadingMore, olderCursor, olderHasMore, pageSize, recentPage, repository]);

  return {
    value: useMemo(
      () => mergeActivities(recentPage?.activities ?? [], older),
      [older, recentPage?.activities],
    ),
    loading: recentPage === null && error === null,
    error,
    fromCache: recentPage?.fromCache ?? false,
    hasPendingWrites: recentPage?.hasPendingWrites ?? false,
    hasMore: olderHasMore ?? recentPage?.hasMore ?? false,
    loadingMore,
    loadMore,
    retry: useCallback(() => {
      setOlder([]);
      setOlderCursor(null);
      setOlderHasMore(null);
      setRecentPage(null);
      setRetryKey((current) => current + 1);
    }, []),
  };
}
