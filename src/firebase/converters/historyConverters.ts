import type { PurchaseHistoryRecord, PurchaseSession } from '@/shared/types';

export class HistoryDocumentIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HistoryDocumentIntegrityError';
  }
}

/**
 * A completed purchase session is the immutable purchase-history header. Price
 * records remain the item-level snapshots; no second mutable history document
 * can drift away from the session finalization transaction.
 */
export function purchaseHistoryRecordFromSession(session: PurchaseSession): PurchaseHistoryRecord {
  if (
    session.status !== 'completed' ||
    session.completedAt === null ||
    session.completedAt === undefined ||
    session.completedBy === null ||
    session.completedBy === undefined ||
    session.paidTotalCents === null ||
    session.paidTotalCents === undefined ||
    session.finalizationState !== 'ready'
  ) {
    throw new HistoryDocumentIntegrityError(
      `A sessão ${session.id} não representa uma compra finalizada consistente.`,
    );
  }

  return {
    id: session.id,
    listId: session.listId,
    listNameSnapshot: session.listNameSnapshot,
    purchaseSessionId: session.id,
    defaultStoreId: session.defaultStoreId ?? null,
    defaultStoreNameSnapshot: session.defaultStoreNameSnapshot ?? null,
    purchasedAt: session.completedAt,
    completedBy: session.completedBy,
    completedByNameSnapshot: session.completedByNameSnapshot ?? null,
    estimatedTotalCents: session.estimatedTotalCents ?? null,
    paidTotalCents: session.paidTotalCents,
    purchasedItemCount: session.purchasedItemCount,
    pendingItemCount: session.pendingItemCount,
  };
}
