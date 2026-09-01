import type { DomainTimestamp, ListItem } from '@/shared/types';

export function timestamp(milliseconds: number): DomainTimestamp {
  return {
    seconds: Math.floor(milliseconds / 1_000),
    nanoseconds: (milliseconds % 1_000) * 1_000_000,
    toDate: () => new Date(milliseconds),
    toMillis: () => milliseconds,
  };
}

export function listItemFixture(overrides: Partial<ListItem> = {}): ListItem {
  return {
    id: 'item-1',
    listId: 'list-1',
    productKey: 'global:rice',
    catalogSource: 'global',
    catalogItemId: 'rice',
    name: 'Arroz',
    normalizedName: 'arroz',
    categoryId: 'food',
    categoryNameSnapshot: 'Alimentos',
    quantity: 1,
    unit: { id: null, name: 'pacote', abbreviation: 'pct' },
    notes: null,
    priority: null,
    tags: [],
    estimatedUnitPriceCents: null,
    estimatedTotalPriceCents: null,
    paidUnitPriceCents: null,
    paidTotalPriceCents: null,
    storeOverrideId: null,
    storeNameSnapshot: null,
    targetPerson: null,
    links: [],
    recurring: null,
    wishlistStatus: null,
    completed: false,
    completedAt: null,
    completedBy: null,
    sortOrder: 1_024,
    deletedAt: null,
    createdBy: 'user-1',
    createdAt: timestamp(1_000),
    updatedBy: 'user-1',
    updatedAt: timestamp(1_000),
    ...overrides,
  };
}
