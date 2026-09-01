import type { ItemReferenceData } from './itemTypes';
import { createItemEditorValues, parseItemEditorValues } from './itemEditorValues';
import { listItemFixture, timestamp } from '../testing/itemTestUtils';

const references: ItemReferenceData = {
  categories: [
    {
      id: 'food',
      kind: 'item',
      source: 'global',
      name: 'Alimentos',
      normalizedName: 'alimentos',
      archived: false,
      deletedAt: null,
    },
  ],
  personalCategories: [],
  personalUnits: [
    {
      id: 'bundle',
      ownerUid: 'user-1',
      name: 'fardo',
      normalizedName: 'fardo',
      abbreviation: 'fd',
      isCustom: true,
      archived: false,
      deletedAt: null,
      createdAt: timestamp(1_000),
      updatedAt: timestamp(1_000),
    },
  ],
  personalTags: [],
  fromCache: false,
  hasPendingWrites: false,
};

describe('item editor values', () => {
  it('parses pt-BR quantities, snapshots references and derives price totals', () => {
    const values = createItemEditorValues(listItemFixture(), references);
    const parsed = parseItemEditorValues(
      {
        ...values,
        quantity: '1,5',
        unitKey: 'personal:bundle',
        estimatedUnitPrice: 'R$ 8,00',
        estimatedTotalPrice: '',
        paidUnitPrice: '7,99',
        paidTotalPrice: '',
        tags: 'urgente, Urgente, café da manhã',
      },
      references,
    );

    expect(parsed).toMatchObject({
      quantity: 1.5,
      unit: { id: 'bundle', name: 'fardo', abbreviation: 'fd' },
      categoryId: 'food',
      categoryNameSnapshot: 'Alimentos',
      estimatedUnitPriceCents: 800,
      estimatedTotalPriceCents: 1_200,
      paidUnitPriceCents: 799,
      paidTotalPriceCents: 1_199,
      tags: ['urgente', 'café da manhã'],
    });
  });

  it('preserves a manual total and validates URLs and recurrence', () => {
    const values = createItemEditorValues(listItemFixture(), references);
    const parsed = parseItemEditorValues(
      {
        ...values,
        quantity: '3',
        paidUnitPrice: '8,00',
        paidTotalPrice: '23,50',
        recurrenceType: 'monthly',
        recurrenceInterval: '2',
        links: [{ id: 'official', label: 'Loja oficial', url: 'https://example.com/item' }],
      },
      references,
    );
    expect(parsed.paidTotalPriceCents).toBe(2_350);
    expect(parsed.recurring).toEqual({ type: 'monthly', interval: 2 });
    expect(parsed.links).toEqual([
      { id: 'official', label: 'Loja oficial', url: 'https://example.com/item' },
    ]);

    expect(() =>
      parseItemEditorValues(
        {
          ...values,
          links: [{ id: 'unsafe', label: 'Inválido', url: 'javascript:alert(1)' }],
        },
        references,
      ),
    ).toThrow(/http|https|link/i);
    expect(() =>
      parseItemEditorValues(
        { ...values, recurrenceType: 'weekly', recurrenceInterval: '0' },
        references,
      ),
    ).toThrow(/intervalo/i);
  });
});
