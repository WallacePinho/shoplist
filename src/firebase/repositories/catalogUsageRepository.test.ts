import type { DomainTimestamp, ListItem } from '@/shared/types';

import { deriveCatalogUsageSignals } from './catalogUsageRepository';

function timestamp(milliseconds: number): DomainTimestamp {
  return {
    seconds: Math.floor(milliseconds / 1_000),
    nanoseconds: (milliseconds % 1_000) * 1_000_000,
    toDate: () => new Date(milliseconds),
    toMillis: () => milliseconds,
  };
}

function item(overrides: Partial<ListItem> = {}): ListItem {
  return {
    id: overrides.id ?? 'item-a',
    listId: overrides.listId ?? 'list-a',
    productKey: overrides.productKey ?? 'global:rice',
    catalogSource: 'catalogSource' in overrides ? overrides.catalogSource : 'global',
    catalogItemId: 'catalogItemId' in overrides ? overrides.catalogItemId : 'rice',
    name: overrides.name ?? 'Arroz',
    normalizedName: overrides.normalizedName ?? 'arroz',
    completed: overrides.completed ?? false,
    completedAt: overrides.completedAt ?? null,
    completedBy: overrides.completedBy ?? null,
    deletedAt: overrides.deletedAt ?? null,
    createdBy: overrides.createdBy ?? 'user-a',
    createdAt: overrides.createdAt ?? timestamp(1_000),
    updatedBy: overrides.updatedBy ?? 'user-a',
    updatedAt: overrides.updatedAt ?? timestamp(1_000),
  };
}

describe('catalog usage derivation', () => {
  it('aggregates occurrences and keeps the most recent completion timestamp', () => {
    const signals = deriveCatalogUsageSignals(
      [
        item({ id: 'rice-a', listId: 'list-a', updatedAt: timestamp(1_000) }),
        item({
          id: 'rice-b',
          listId: 'list-b',
          completed: true,
          completedAt: timestamp(5_000),
          updatedAt: timestamp(4_000),
        }),
        item({
          id: 'beans',
          productKey: 'global:beans',
          catalogItemId: 'beans',
          name: 'Feijão',
          normalizedName: 'feijao',
          updatedAt: timestamp(3_000),
        }),
      ],
      'user-a',
    );

    expect(signals).toHaveLength(2);
    expect(signals[0]).toEqual(
      expect.objectContaining({
        catalogSource: 'global',
        catalogItemId: 'rice',
        occurrenceCount: 2,
        itemNameSnapshot: 'Arroz',
      }),
    );
    expect(signals[0]?.lastUsedAt?.toMillis()).toBe(5_000);
  });

  it('never exposes another member personal catalog reference', () => {
    const signals = deriveCatalogUsageSignals(
      [
        item({
          id: 'shared-private',
          catalogSource: 'personal',
          catalogItemId: 'private-coffee-id',
          productKey: 'personal:user-b:private-coffee-id',
          name: 'Café da Bel',
          normalizedName: 'cafe da bel',
          createdBy: 'user-b',
        }),
        item({
          id: 'own-private',
          catalogSource: 'personal',
          catalogItemId: 'own-coffee-id',
          productKey: 'personal:user-a:own-coffee-id',
          name: 'Meu café',
          normalizedName: 'meu cafe',
          createdBy: 'user-a',
        }),
      ],
      'user-a',
    );

    const shared = signals.find((signal) => signal.itemNameSnapshot === 'Café da Bel');
    expect(shared?.catalogSource).toBeUndefined();
    expect(shared?.catalogItemId).toBeUndefined();
    expect(signals.find((signal) => signal.itemNameSnapshot === 'Meu café')).toEqual(
      expect.objectContaining({ catalogSource: 'personal', catalogItemId: 'own-coffee-id' }),
    );
  });

  it('aggregates legacy name snapshots and ignores soft-deleted items', () => {
    const signals = deriveCatalogUsageSignals(
      [
        item({
          id: 'legacy-a',
          catalogSource: null,
          catalogItemId: null,
          name: 'Pão de Açúcar',
          normalizedName: 'pao de acucar',
        }),
        item({
          id: 'legacy-b',
          catalogSource: null,
          catalogItemId: null,
          name: 'Pao de Acucar',
          normalizedName: 'pao de acucar',
        }),
        item({ id: 'deleted', deletedAt: timestamp(3_000) }),
      ],
      'user-a',
    );

    expect(signals).toHaveLength(1);
    expect(signals[0]).toEqual(
      expect.objectContaining({ occurrenceCount: 2, catalogItemId: undefined }),
    );
  });
});
