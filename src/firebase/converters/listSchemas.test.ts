import { describe, expect, it } from 'vitest';

import type { DomainTimestamp } from '@/shared/types';

import {
  appListDocumentSchema,
  listItemDocumentSchema,
  listMemberDocumentSchema,
} from './listSchemas';

const time: DomainTimestamp = {
  seconds: 1_700_000_000,
  nanoseconds: 0,
  toDate: () => new Date(1_700_000_000_000),
  toMillis: () => 1_700_000_000_000,
};

function persistedList() {
  return {
    id: 'list-a',
    name: 'Compras',
    normalizedName: 'compras',
    type: 'shopping' as const,
    ownerUid: 'user-a',
    status: 'active' as const,
    sortMode: 'category' as const,
    completedItemsBehavior: 'move_to_bottom' as const,
    activePurchaseSessionId: null,
    deletedAt: null,
    purgeAfter: null,
    purgeState: 'none' as const,
    createdBy: 'user-a',
    createdAt: time,
    updatedBy: 'user-a',
    updatedAt: time,
  };
}

function persistedItem() {
  return {
    id: 'item-a',
    listId: 'list-a',
    productKey: 'lineage:stable-identity',
    catalogSource: null,
    catalogItemId: null,
    name: 'Arroz',
    normalizedName: 'arroz',
    completed: false,
    completedAt: null,
    completedBy: null,
    deletedAt: null,
    createdBy: 'user-a',
    createdAt: time,
    updatedBy: 'user-a',
    updatedAt: time,
  };
}

describe('list Firestore schemas', () => {
  it('accepts the explicit nulls required by list invariants', () => {
    expect(appListDocumentSchema.parse(persistedList())).toMatchObject({
      activePurchaseSessionId: null,
      deletedAt: null,
    });
    expect(listItemDocumentSchema.parse(persistedItem())).toMatchObject({
      productKey: 'lineage:stable-identity',
      catalogSource: null,
      catalogItemId: null,
      completedAt: null,
      completedBy: null,
    });
  });

  it('requires complete and internally consistent duplication progress', () => {
    const copying = {
      ...persistedList(),
      duplicationOperationId: 'operation-a',
      duplicationRequestHash: 'a'.repeat(64),
      duplicationSourceListId: 'source-a',
      duplicationState: 'copying' as const,
      duplicationExpectedItemCount: 2,
      duplicationItemsCopied: 1,
      duplicationExpectedMemberCount: 1,
      duplicationMembersCopied: 0,
    };
    expect(appListDocumentSchema.safeParse(copying).success).toBe(true);
    expect(
      appListDocumentSchema.safeParse({ ...copying, duplicationRequestHash: undefined }).success,
    ).toBe(false);
    expect(
      appListDocumentSchema.safeParse({
        ...copying,
        duplicationState: 'ready',
      }).success,
    ).toBe(false);
    expect(
      appListDocumentSchema.safeParse({
        ...copying,
        duplicationState: 'ready',
        duplicationItemsCopied: 2,
        duplicationMembersCopied: 1,
      }).success,
    ).toBe(true);
  });

  it('rejects items without stable identity or explicit catalog lineage', () => {
    const withoutProductKey: Record<string, unknown> = { ...persistedItem() };
    const withoutCatalogSource: Record<string, unknown> = { ...persistedItem() };
    delete withoutProductKey.productKey;
    delete withoutCatalogSource.catalogSource;
    expect(listItemDocumentSchema.safeParse(withoutProductKey).success).toBe(false);
    expect(listItemDocumentSchema.safeParse(withoutCatalogSource).success).toBe(false);
    expect(
      listItemDocumentSchema.safeParse({
        ...persistedItem(),
        productKey: 'global:another',
        catalogSource: 'global',
        catalogItemId: 'rice',
      }).success,
    ).toBe(false);
    expect(
      listItemDocumentSchema.safeParse({
        ...persistedItem(),
        productKey: 'personal:user-a:rice',
        catalogSource: 'personal',
        catalogItemId: 'rice',
      }).success,
    ).toBe(true);
  });

  it('validates the member uid stored in the document body', () => {
    expect(
      listMemberDocumentSchema.parse({
        uid: 'user-a',
        role: 'owner',
        joinedAt: time,
        invitedBy: null,
      }),
    ).toMatchObject({ uid: 'user-a', role: 'owner' });
    expect(
      listMemberDocumentSchema.safeParse({ uid: '', role: 'owner', joinedAt: time }).success,
    ).toBe(false);
  });
});
