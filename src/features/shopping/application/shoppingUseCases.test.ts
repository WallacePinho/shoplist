import { describe, expect, it, vi } from 'vitest';

import type { ListItem } from '@/shared/types';

import type { ShoppingRepository } from './shoppingRepository';
import {
  ShoppingPendingWritesError,
  ShoppingPermissionError,
  finalizePurchaseSession,
  savePurchaseItem,
  startPurchaseSession,
} from './shoppingUseCases';

const timestamp = {
  seconds: 1,
  nanoseconds: 0,
  toDate: () => new Date(1_000),
  toMillis: () => 1_000,
};

const listItem: ListItem = {
  id: 'item-1',
  listId: 'list-1',
  productKey: 'global:rice',
  name: 'Arroz',
  normalizedName: 'arroz',
  completed: false,
  deletedAt: null,
  createdBy: 'owner',
  createdAt: timestamp,
  updatedBy: 'owner',
  updatedAt: timestamp,
};

function repository(): ShoppingRepository {
  return {
    watchStores: vi.fn(() => () => undefined),
    watchShoppingItems: vi.fn(() => () => undefined),
    watchActiveSession: vi.fn(() => () => undefined),
    watchSessionRecords: vi.fn(() => () => undefined),
    createStore: vi.fn(),
    updateStore: vi.fn(() => Promise.resolve()),
    setStoreArchived: vi.fn(() => Promise.resolve()),
    softDeleteStore: vi.fn(() => Promise.resolve()),
    restoreStore: vi.fn(() => Promise.resolve()),
    purgeStore: vi.fn(() => Promise.resolve()),
    startSession: vi.fn(),
    updatePurchaseItem: vi.fn(() => Promise.resolve()),
    cancelSession: vi.fn(() => Promise.resolve()),
    finalizeSession: vi.fn(),
  };
}

describe('shopping use cases', () => {
  it('keeps start and finalization owner-only before persistence', () => {
    const gateway = repository();
    expect(() =>
      startPurchaseSession(gateway, {
        actorUid: 'editor',
        actorDisplayName: 'Editor',
        listId: 'list-1',
        listName: 'Compras',
        role: 'editor',
        defaultStoreId: null,
        defaultStoreNameSnapshot: null,
      }),
    ).toThrow(ShoppingPermissionError);
    expect(() =>
      finalizePurchaseSession(gateway, {
        actorUid: 'editor',
        actorDisplayName: 'Editor',
        listId: 'list-1',
        listName: 'Compras',
        sessionId: 'session-1',
        role: 'editor',
        resolution: 'keep_in_list',
        hasPendingWrites: false,
      }),
    ).toThrow(ShoppingPermissionError);
  });

  it('lets editors participate and calculates a total in cents', async () => {
    const gateway = repository();
    const updatePurchaseItem = vi.spyOn(gateway, 'updatePurchaseItem');
    await savePurchaseItem(gateway, {
      actorUid: 'editor',
      listId: 'list-1',
      sessionId: 'session-1',
      role: 'editor',
      item: listItem,
      existingRecord: null,
      purchased: true,
      quantity: 1.5,
      unitPriceCents: 333,
      totalPriceCents: null,
      editedPrice: 'unit',
      storeOverrideId: null,
      storeOverrideNameSnapshot: null,
    });
    expect(updatePurchaseItem).toHaveBeenCalledWith(
      expect.objectContaining({ paidUnitPriceCents: 333, paidTotalPriceCents: 500 }),
    );
  });

  it('does not finalize while local writes are pending', () => {
    const gateway = repository();
    expect(() =>
      finalizePurchaseSession(gateway, {
        actorUid: 'owner',
        actorDisplayName: 'Owner',
        listId: 'list-1',
        listName: 'Compras',
        sessionId: 'session-1',
        role: 'owner',
        resolution: 'keep_in_list',
        hasPendingWrites: true,
      }),
    ).toThrow(ShoppingPendingWritesError);
  });
});
