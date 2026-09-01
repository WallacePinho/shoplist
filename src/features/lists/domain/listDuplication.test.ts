import { describe, expect, it } from 'vitest';

import type { DomainTimestamp } from '@/shared/types';

import { testList } from '../testing/listTestUtils';
import {
  createDuplicationRequestHash,
  createInitialDuplicateSelection,
  prepareDuplicatedItem,
  prepareDuplicatedListMetadata,
  prepareSelectedDuplicatedItems,
  selectDuplicateItemIds,
  suggestDuplicatedListName,
  type DuplicateListItemSource,
} from './listDuplication';

const time: DomainTimestamp = {
  seconds: 1,
  nanoseconds: 0,
  toDate: () => new Date(1_000),
  toMillis: () => 1_000,
};

function item(
  id: string,
  overrides: Partial<DuplicateListItemSource> = {},
): DuplicateListItemSource {
  return {
    id,
    listId: 'source-list',
    productKey: `global:${id}`,
    name: `Item ${id}`,
    normalizedName: `item ${id}`,
    completed: true,
    completedAt: time,
    completedBy: 'user-a',
    paidUnitPriceCents: 999,
    paidTotalPriceCents: 1_998,
    storeOverrideId: 'store-a',
    storeNameSnapshot: 'Mercado antigo',
    createdBy: 'user-a',
    updatedBy: 'user-a',
    createdAt: time,
    updatedAt: time,
    deletedAt: null,
    ...overrides,
  };
}

describe('list duplication', () => {
  it('derives a stable request hash independent of selection order and duplicates', async () => {
    const base = {
      actorUid: 'user-a',
      sourceListId: 'list-a',
      newName: ' Compras Setembro ',
      selectedItemIds: ['b', 'a', 'b'],
      copyMembers: false,
    } as const;
    const [first, reordered, changed] = await Promise.all([
      createDuplicationRequestHash(base),
      createDuplicationRequestHash({ ...base, selectedItemIds: ['a', 'b'] }),
      createDuplicationRequestHash({ ...base, copyMembers: true }),
    ]);

    expect(first).toMatch(/^[a-f0-9]{64}$/u);
    expect(reordered).toBe(first);
    expect(changed).not.toBe(first);
  });

  it('suggests the next Portuguese month and rolls the year safely', () => {
    expect(suggestDuplicatedListName('Compras Agosto 2026')).toBe('Compras Setembro 2026');
    expect(suggestDuplicatedListName('Compras dezembro 2026')).toBe('Compras Janeiro 2027');
    expect(suggestDuplicatedListName('Eletrodomésticos')).toBe('Eletrodomésticos (cópia)');
  });

  it('preselects recurring items, with all as fallback', () => {
    const recurring = item('recurring', { recurring: { type: 'monthly', interval: 1 } });
    const normal = item('normal');
    const deleted = item('deleted', {
      recurring: { type: 'weekly', interval: 1 },
      deletedAt: time,
    });

    expect(createInitialDuplicateSelection([recurring, normal, deleted])).toEqual(['recurring']);
    expect(createInitialDuplicateSelection([normal])).toEqual(['normal']);
    expect(selectDuplicateItemIds([recurring, normal, deleted], 'all')).toEqual([
      'recurring',
      'normal',
    ]);
    expect(selectDuplicateItemIds([recurring, normal], 'none')).toEqual([]);
  });

  it('copies semantic snapshots but resets all purchase state', () => {
    const source = item('rice', {
      name: 'Arroz Integral',
      estimatedUnitPriceCents: 1_500,
      estimatedTotalPriceCents: 3_000,
      quantity: 2,
      recurring: { type: 'monthly', interval: 1 },
      tags: ['recorrente'],
      links: [{ id: 'link', label: 'Loja', url: 'https://example.com' }],
    });

    const duplicated = prepareDuplicatedItem(source);
    expect(duplicated).toMatchObject({
      sourceItemId: 'rice',
      productKey: 'global:rice',
      name: 'Arroz Integral',
      normalizedName: 'arroz integral',
      estimatedUnitPriceCents: 1_500,
      estimatedTotalPriceCents: 3_000,
      completed: false,
    });
    expect(duplicated).not.toHaveProperty('paidUnitPriceCents');
    expect(duplicated).not.toHaveProperty('paidTotalPriceCents');
    expect(duplicated).not.toHaveProperty('completedAt');
    expect(duplicated).not.toHaveProperty('completedBy');
    expect(duplicated).not.toHaveProperty('storeOverrideId');
    expect(duplicated.tags).not.toBe(source.tags);
    expect(duplicated.links).not.toBe(source.links);
  });

  it('creates an active private aggregate owned by the duplicating user', () => {
    const source = testList({
      ownerUid: 'original-owner',
      status: 'archived',
      activePurchaseSessionId: 'old-session',
      categoryId: 'home',
      categoryNameSnapshot: 'Casa',
      budgetCents: 50_000,
    });

    expect(
      prepareDuplicatedListMetadata(source, '  Compras Setembro 2026  ', 'duplicator'),
    ).toMatchObject({
      name: 'Compras Setembro 2026',
      normalizedName: 'compras setembro 2026',
      ownerUid: 'duplicator',
      status: 'active',
      activePurchaseSessionId: null,
      deletedAt: null,
      createdBy: 'duplicator',
      updatedBy: 'duplicator',
      categoryNameSnapshot: 'Casa',
      budgetCents: 50_000,
    });
  });

  it('copies only selected live items', () => {
    expect(
      prepareSelectedDuplicatedItems(
        [item('a'), item('b'), item('deleted', { deletedAt: time })],
        ['b', 'deleted'],
      ).map(({ sourceItemId }) => sourceItemId),
    ).toEqual(['b']);
  });
});
