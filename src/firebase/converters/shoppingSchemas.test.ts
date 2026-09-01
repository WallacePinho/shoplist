import { Timestamp } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';

import {
  priceRecordDocumentSchema,
  purchaseSessionDocumentSchema,
  purchaseSessionItemRecordDocumentSchema,
  storeDocumentSchema,
} from './shoppingSchemas';

const now = Timestamp.fromDate(new Date('2026-08-15T12:00:00.000Z'));

describe('shopping Firestore schemas', () => {
  it('validates private stores and rejects unmodelled fields', () => {
    const store = {
      id: 'store-1',
      ownerUid: 'owner-a',
      name: 'Mercado Central',
      normalizedName: 'mercado central',
      notes: null,
      archived: false,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    expect(storeDocumentSchema.parse(store)).toEqual(store);
    expect(storeDocumentSchema.safeParse({ ...store, leaked: true }).success).toBe(false);
  });

  it('requires a complete resumable finalization marker', () => {
    const session = {
      id: 'session-1',
      listId: 'list-1',
      listNameSnapshot: 'Compras agosto',
      status: 'active' as const,
      defaultStoreId: null,
      defaultStoreNameSnapshot: 'Feira do bairro',
      startedBy: 'owner-a',
      startedAt: now,
      completedBy: null,
      completedByNameSnapshot: null,
      completedAt: null,
      cancelledBy: null,
      cancelledAt: null,
      estimatedTotalCents: null,
      paidTotalCents: null,
      purchasedItemCount: 0,
      pendingItemCount: 0,
      finalizationState: 'freezing' as const,
      finalizationCommitId: 'commit-1',
      finalizationStartedAt: now,
      pendingItemsResolution: 'create_new_list' as const,
      pendingListId: 'list-2',
      pendingListNameSnapshot: 'Pendentes',
      materializedItemCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    expect(purchaseSessionDocumentSchema.parse(session)).toEqual(session);
    expect(
      purchaseSessionDocumentSchema.safeParse({ ...session, materializedItemCount: -1 }).success,
    ).toBe(false);
  });

  it('preserves item/store snapshots and accepts a known zero price', () => {
    const sessionRecord = {
      id: 'item-1',
      listId: 'list-1',
      purchaseSessionId: 'session-1',
      listItemId: 'item-1',
      productKey: 'global:rice',
      catalogSource: 'global' as const,
      catalogItemId: 'rice',
      itemNameSnapshot: 'Arroz',
      categoryNameSnapshot: 'Alimentos',
      quantity: 2,
      unit: { name: 'pacote', abbreviation: 'pct' },
      purchased: true,
      paidUnitPriceCents: 0,
      paidTotalPriceCents: 0,
      storeOverrideId: 'store-1',
      storeOverrideNameSnapshot: 'Mercado antigo',
      updatedBy: 'editor-b',
      createdAt: now,
      updatedAt: now,
    };
    expect(purchaseSessionItemRecordDocumentSchema.parse(sessionRecord)).toEqual(sessionRecord);

    const priceRecord = {
      id: 'session-1_item-1',
      listId: 'list-1',
      listNameSnapshot: 'Compras agosto',
      listItemId: 'item-1',
      purchaseSessionId: 'session-1',
      finalizationCommitId: 'commit-1',
      productKey: 'global:rice',
      catalogSource: 'global' as const,
      catalogItemId: 'rice',
      itemNameSnapshot: 'Arroz',
      normalizedItemName: 'arroz',
      searchTokens: ['arroz'],
      searchPrefixes: ['a', 'ar', 'arr', 'arro', 'arroz'],
      categoryNameSnapshot: 'Alimentos',
      storeId: 'store-1',
      storeNameSnapshot: 'Mercado antigo',
      quantity: 2,
      unitSnapshot: 'pct',
      unitPriceCents: 0,
      priceKnown: true,
      totalPriceCents: 0,
      purchasedAt: now,
      recordedBy: 'editor-b',
    };
    expect(priceRecordDocumentSchema.parse(priceRecord)).toEqual(priceRecord);
    expect(
      priceRecordDocumentSchema.safeParse({
        ...priceRecord,
        priceKnown: false,
        totalPriceCents: 0,
      }).success,
    ).toBe(false);
  });
});
