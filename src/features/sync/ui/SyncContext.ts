import { createContext, useContext } from 'react';

import type { SyncSourceSignal, SyncViewState } from '../domain/syncState';

export interface SyncContextValue extends SyncViewState {
  readonly lastServerConfirmationAt: number | null;
  readonly retry: () => Promise<void>;
  readonly reportError: (error: unknown) => void;
  readonly clearError: () => void;
  readonly setSource: (key: string, signal: SyncSourceSignal | null) => void;
  readonly endSession: (options: EndSessionOptions) => Promise<EndSessionResult>;
}

export interface EndSessionOptions {
  /** Explicit consent to discard Firestore writes that cannot be sent while offline. */
  readonly discardPendingWrites: boolean;
  /** Destructive account operations must never run against an offline cache. */
  readonly requireOnline?: boolean;
  /** Runs with Firestore and Auth still active, after pending writes are drained. */
  readonly beforeTerminate?: () => Promise<void>;
  readonly signOut: () => Promise<void>;
}

export type EndSessionResult = 'completed' | 'discard-confirmation-required' | 'online-required';

export const SyncContext = createContext<SyncContextValue | null>(null);

export function useSync(): SyncContextValue {
  const value = useContext(SyncContext);
  if (value === null) throw new Error('useSync deve ser usado dentro de SyncProvider.');
  return value;
}

export function useOptionalSync(): SyncContextValue | null {
  return useContext(SyncContext);
}
