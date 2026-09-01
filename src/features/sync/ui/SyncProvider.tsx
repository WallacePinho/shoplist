import {
  clearIndexedDbPersistence,
  enableNetwork,
  terminate,
  waitForPendingWrites,
  type Firestore,
} from 'firebase/firestore';
import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';

import { deriveSyncView, type ConnectivityState, type SyncSourceSignal } from '../domain/syncState';
import {
  SyncContext,
  type EndSessionOptions,
  type EndSessionResult,
  type SyncContextValue,
} from './SyncContext';

function currentConnectivity(): ConnectivityState {
  return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online';
}

export interface SyncProviderProps extends PropsWithChildren {
  readonly firestore: Firestore;
  readonly persistentCacheEnabled?: boolean;
  readonly drainPendingWrites?: (firestore: Firestore) => Promise<void>;
  readonly terminateFirestore?: (firestore: Firestore) => Promise<void>;
  readonly clearPersistentCache?: (firestore: Firestore) => Promise<void>;
  readonly reloadApplication?: () => void;
}

function reloadCurrentApplication(): void {
  globalThis.location?.reload();
}

export function SyncProvider({
  clearPersistentCache = clearIndexedDbPersistence,
  children,
  drainPendingWrites = waitForPendingWrites,
  firestore,
  persistentCacheEnabled = true,
  reloadApplication = reloadCurrentApplication,
  terminateFirestore = terminate,
}: SyncProviderProps) {
  const [connectivity, setConnectivity] = useState<ConnectivityState>(currentConnectivity);
  const [sources, setSources] = useState<ReadonlyMap<string, SyncSourceSignal>>(() => new Map());
  const sourcesRef = useRef(new Map<string, SyncSourceSignal>());
  const [lastServerConfirmationAt, setLastServerConfirmationAt] = useState<number | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    const online = () => setConnectivity('online');
    const offline = () => setConnectivity('offline');
    globalThis.addEventListener('online', online);
    globalThis.addEventListener('offline', offline);
    return () => {
      globalThis.removeEventListener('online', online);
      globalThis.removeEventListener('offline', offline);
    };
  }, []);

  const setSource = useCallback(
    (key: string, signal: SyncSourceSignal | null) => {
      const previous = sourcesRef.current.get(key);
      const next = new Map(sourcesRef.current);
      if (signal === null) next.delete(key);
      else next.set(key, signal);

      if (signal === null && previous?.hasPendingWrites === true) {
        const drainKey = `pending:${key}:${Date.now()}`;
        next.set(drainKey, { fromCache: false, hasPendingWrites: true });
        void drainPendingWrites(firestore).then(
          () => {
            const drained = new Map(sourcesRef.current);
            drained.delete(drainKey);
            sourcesRef.current = drained;
            setSources(drained);
            setLastServerConfirmationAt(Date.now());
          },
          (cause: unknown) => setError(cause),
        );
      }

      sourcesRef.current = next;
      setSources(next);
      if (signal !== null && !signal.fromCache) setLastServerConfirmationAt(Date.now());
    },
    [drainPendingWrites, firestore],
  );

  const retry = useCallback(async () => {
    setRetrying(true);
    setError(null);
    try {
      await enableNetwork(firestore);
      setConnectivity(currentConnectivity());
    } catch (cause: unknown) {
      setError(cause);
      throw cause;
    } finally {
      setRetrying(false);
    }
  }, [firestore]);

  const endSession = useCallback(
    async (options: EndSessionOptions): Promise<EndSessionResult> => {
      const hasPendingWrites = [...sourcesRef.current.values()].some(
        (source) => source.hasPendingWrites,
      );

      if (connectivity === 'offline' && options.requireOnline === true) {
        return 'online-required';
      }

      if (connectivity === 'offline' && hasPendingWrites && !options.discardPendingWrites) {
        return 'discard-confirmation-required';
      }

      setError(null);
      if (connectivity === 'online' && !options.discardPendingWrites) {
        await drainPendingWrites(firestore);
      }

      if (options.beforeTerminate !== undefined) {
        await options.beforeTerminate();
        if (connectivity === 'online' && !options.discardPendingWrites) {
          await drainPendingWrites(firestore);
        }
      }

      // Firestore requires a terminated instance before its IndexedDB cache can
      // be cleared. If another tab still owns the database this throws before
      // sign-out, preventing a second identity from reusing the same cache.
      try {
        await terminateFirestore(firestore);
        if (persistentCacheEnabled) {
          await clearPersistentCache(firestore);
        }
      } catch (cause: unknown) {
        // Once termination has started, this Firestore instance may no longer
        // be usable even when IndexedDB cleanup fails (for example, because
        // another tab still owns the database). Keep Auth intact and reload so
        // a retry gets a fresh runtime instead of writing through a dead one.
        reloadApplication();
        throw cause;
      }

      try {
        await options.signOut();
      } finally {
        // The cached Firebase runtime now references a terminated Firestore
        // instance. Reloading creates an isolated runtime for the next login.
        reloadApplication();
      }

      return 'completed';
    },
    [
      clearPersistentCache,
      connectivity,
      drainPendingWrites,
      firestore,
      persistentCacheEnabled,
      reloadApplication,
      terminateFirestore,
    ],
  );

  const sourceValues = useMemo(() => [...sources.values()], [sources]);
  const view = deriveSyncView({
    connectivity,
    sources: sourceValues,
    hasServerConfirmation: lastServerConfirmationAt !== null,
    retrying,
    error,
  });
  const value = useMemo<SyncContextValue>(
    () => ({
      ...view,
      lastServerConfirmationAt,
      retry,
      reportError: setError,
      clearError: () => setError(null),
      setSource,
      endSession,
    }),
    [endSession, lastServerConfirmationAt, retry, setSource, view],
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}
