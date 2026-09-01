import type {
  ListItem,
  ListRole,
  PendingItemsResolution,
  PurchaseSession,
  PurchaseSessionItemRecord,
  Store,
} from '@/shared/types';

import type {
  ActivePurchaseSessionSnapshot,
  PurchaseSessionRecordsSnapshot,
  ShoppingItemsSnapshot,
} from '../domain';

export type ShoppingUnsubscribe = () => void;

export interface ShoppingRepositoryObserver<T> {
  readonly next: (value: T) => void;
  readonly error: (error: unknown) => void;
}

export interface StoresSnapshot {
  readonly stores: readonly Store[];
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface StoreCommand {
  readonly actorUid: string;
  readonly name: string;
  readonly notes?: string | null;
}

export interface UpdateStoreCommand extends StoreCommand {
  readonly storeId: string;
}

export interface StoreMutationCommand {
  readonly actorUid: string;
  readonly storeId: string;
}

export interface SetStoreArchivedCommand extends StoreMutationCommand {
  readonly archived: boolean;
}

export interface StartPurchaseSessionCommand {
  readonly actorUid: string;
  readonly actorDisplayName: string | null;
  readonly listId: string;
  readonly listName: string;
  readonly role: ListRole;
  readonly defaultStoreId: string | null;
  readonly defaultStoreNameSnapshot: string | null;
}

export interface UpdatePurchaseItemCommand {
  readonly actorUid: string;
  readonly listId: string;
  readonly sessionId: string;
  readonly role: ListRole;
  readonly item: ListItem;
  readonly existingRecord: PurchaseSessionItemRecord | null;
  readonly purchased: boolean;
  readonly quantity: number;
  readonly paidUnitPriceCents: number | null;
  readonly paidTotalPriceCents: number | null;
  readonly storeOverrideId: string | null;
  readonly storeOverrideNameSnapshot: string | null;
}

export interface CancelPurchaseSessionCommand {
  readonly actorUid: string;
  readonly listId: string;
  readonly sessionId: string;
  readonly role: ListRole;
}

export interface FinalizePurchaseSessionCommand {
  readonly actorUid: string;
  readonly actorDisplayName: string | null;
  readonly listId: string;
  readonly listName: string;
  readonly sessionId: string;
  readonly role: ListRole;
  readonly resolution: PendingItemsResolution;
  readonly pendingListName?: string;
  /** Finalization is server-authoritative and must not race queued local writes. */
  readonly hasPendingWrites: boolean;
}

export type PurchaseFinalizationPhase =
  | 'freezing'
  | 'materializing_history'
  | 'copying_pending_items'
  | 'ready'
  | 'committing';

export interface PurchaseFinalizationProgress {
  readonly phase: PurchaseFinalizationPhase;
  readonly processedDocuments: number;
  readonly totalDocuments: number | null;
}

export interface PurchaseFinalizationResult {
  readonly session: PurchaseSession;
  readonly pendingListId: string | null;
}

/**
 * Firestore boundary for active shopping. Realtime reads expose cache/pending
 * metadata; the finalization protocol is resumable and server-only.
 */
export interface ShoppingRepository {
  watchStores(
    actorUid: string,
    observer: ShoppingRepositoryObserver<StoresSnapshot>,
  ): ShoppingUnsubscribe;
  watchShoppingItems(
    listId: string,
    observer: ShoppingRepositoryObserver<ShoppingItemsSnapshot>,
  ): ShoppingUnsubscribe;
  watchActiveSession(
    listId: string,
    observer: ShoppingRepositoryObserver<ActivePurchaseSessionSnapshot>,
  ): ShoppingUnsubscribe;
  watchSessionRecords(
    listId: string,
    sessionId: string,
    observer: ShoppingRepositoryObserver<PurchaseSessionRecordsSnapshot>,
  ): ShoppingUnsubscribe;

  createStore(command: StoreCommand): Promise<Store>;
  updateStore(command: UpdateStoreCommand): Promise<void>;
  setStoreArchived(command: SetStoreArchivedCommand): Promise<void>;
  softDeleteStore(command: StoreMutationCommand): Promise<void>;
  restoreStore(command: StoreMutationCommand): Promise<void>;
  purgeStore(command: StoreMutationCommand): Promise<void>;

  startSession(command: StartPurchaseSessionCommand): Promise<PurchaseSession>;
  updatePurchaseItem(command: UpdatePurchaseItemCommand): Promise<void>;
  cancelSession(command: CancelPurchaseSessionCommand): Promise<void>;
  finalizeSession(
    command: FinalizePurchaseSessionCommand,
    onProgress?: (progress: PurchaseFinalizationProgress) => void,
  ): Promise<PurchaseFinalizationResult>;
}
