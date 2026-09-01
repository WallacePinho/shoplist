import type { DomainTimestamp, PurchaseSession } from '@/shared/types';

import {
  HistoryDocumentIntegrityError,
  purchaseHistoryRecordFromSession,
} from './historyConverters';

const timestamp: DomainTimestamp = {
  seconds: 1,
  nanoseconds: 0,
  toDate: () => new Date(1_000),
  toMillis: () => 1_000,
};

function session(overrides: Partial<PurchaseSession> = {}): PurchaseSession {
  return {
    id: overrides.id ?? 'session-a',
    listId: overrides.listId ?? 'list-a',
    listNameSnapshot: overrides.listNameSnapshot ?? 'Compras antigas',
    status: overrides.status ?? 'completed',
    defaultStoreId: overrides.defaultStoreId ?? 'store-a',
    defaultStoreNameSnapshot: overrides.defaultStoreNameSnapshot ?? 'Mercado antigo',
    startedBy: overrides.startedBy ?? 'owner-a',
    startedAt: overrides.startedAt ?? timestamp,
    completedBy: 'completedBy' in overrides ? overrides.completedBy : 'owner-a',
    completedByNameSnapshot:
      'completedByNameSnapshot' in overrides ? overrides.completedByNameSnapshot : 'Wallace',
    completedAt: 'completedAt' in overrides ? overrides.completedAt : timestamp,
    estimatedTotalCents: overrides.estimatedTotalCents ?? 3_000,
    paidTotalCents: 'paidTotalCents' in overrides ? overrides.paidTotalCents : 3_190,
    purchasedItemCount: overrides.purchasedItemCount ?? 1,
    pendingItemCount: overrides.pendingItemCount ?? 0,
    finalizationState: overrides.finalizationState ?? 'ready',
    finalizationCommitId: overrides.finalizationCommitId ?? 'commit-a',
    finalizationStartedAt: overrides.finalizationStartedAt ?? timestamp,
    materializedItemCount: overrides.materializedItemCount ?? 1,
    createdAt: overrides.createdAt ?? timestamp,
    updatedAt: overrides.updatedAt ?? timestamp,
  };
}

describe('history converters', () => {
  it('projects a finalized session without dereferencing current list or store data', () => {
    expect(purchaseHistoryRecordFromSession(session())).toEqual(
      expect.objectContaining({
        listNameSnapshot: 'Compras antigas',
        defaultStoreNameSnapshot: 'Mercado antigo',
        paidTotalCents: 3_190,
      }),
    );
  });

  it('rejects partial completed data rather than presenting a corrupt history', () => {
    expect(() => purchaseHistoryRecordFromSession(session({ completedAt: null }))).toThrow(
      HistoryDocumentIntegrityError,
    );
    expect(() =>
      purchaseHistoryRecordFromSession(session({ finalizationState: 'materializing' })),
    ).toThrow(HistoryDocumentIntegrityError);
  });
});
