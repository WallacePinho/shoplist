import { useEffect } from 'react';

import type { SyncSourceSignal } from '../domain/syncState';
import { useOptionalSync } from './SyncContext';

export function useSyncSource(key: string, signal: SyncSourceSignal, enabled = true): void {
  const sync = useOptionalSync();
  const setSource = sync?.setSource;
  const { fromCache, hasPendingWrites } = signal;

  useEffect(() => {
    if (!enabled || setSource === undefined) return;
    setSource(key, { fromCache, hasPendingWrites });
    return () => setSource(key, null);
  }, [enabled, fromCache, hasPendingWrites, key, setSource]);
}
