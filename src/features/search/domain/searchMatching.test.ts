import type { AppList, CatalogItem, PriceRecord } from '@/shared/types';

import {
  catalogCandidateTokens,
  historyCandidateTokens,
  listCandidateTokens,
  matchesSearchTokenPrefixes,
} from './searchMatching';

const timestamp = {
  seconds: 1,
  nanoseconds: 0,
  toDate: () => new Date(1_000),
  toMillis: () => 1_000,
};

describe('search matching', () => {
  it('matches every normalized query prefix rather than only the first word', () => {
    expect(matchesSearchTokenPrefixes(['air', 'fry'], ['air', 'fryer', 'mondial'])).toBe(true);
    expect(matchesSearchTokenPrefixes(['air', 'inox'], ['air', 'fryer', 'mondial'])).toBe(false);
    expect(matchesSearchTokenPrefixes([], ['air'])).toBe(false);
  });

  it('builds list candidates from private-safe list snapshots', () => {
    const list: AppList = {
      id: 'list-a',
      name: 'Compras do mês',
      normalizedName: 'compras do mes',
      description: 'Pão e café',
      categoryNameSnapshot: 'Família',
      type: 'shopping',
      ownerUid: 'user-a',
      status: 'active',
      sortMode: 'category',
      completedItemsBehavior: 'move_to_bottom',
      deletedAt: null,
      createdBy: 'user-a',
      createdAt: timestamp,
      updatedBy: 'user-a',
      updatedAt: timestamp,
    };

    expect(listCandidateTokens(list)).toEqual(
      expect.arrayContaining(['compras', 'mes', 'pao', 'cafe', 'familia']),
    );
  });

  it('includes aliases, tags and units when refining catalog candidates', () => {
    const item: CatalogItem = {
      id: 'coffee',
      source: 'personal',
      name: 'Café Pilão',
      normalizedName: 'cafe pilao',
      aliases: ['café torrado'],
      tags: ['café da manhã'],
      defaultUnit: { name: 'pacote', abbreviation: 'pct' },
      archived: false,
      deletedAt: null,
    };

    expect(catalogCandidateTokens(item)).toEqual(
      expect.arrayContaining(['cafe', 'pilao', 'torrado', 'manha', 'pacote', 'pct']),
    );
  });

  it('uses immutable history snapshots for local multi-token refinement', () => {
    const record: PriceRecord = {
      id: 'session_item',
      listId: 'list-a',
      listNameSnapshot: 'Compras Agosto',
      listItemId: 'item-a',
      purchaseSessionId: 'session-a',
      finalizationCommitId: 'commit-a',
      productKey: 'global:bread',
      itemNameSnapshot: 'Pão de Açúcar',
      normalizedItemName: 'pao de acucar',
      searchTokens: ['pao', 'de', 'acucar'],
      searchPrefixes: ['p', 'pa', 'pao'],
      storeNameSnapshot: 'Mercado Central',
      priceKnown: true,
      totalPriceCents: 1_299,
      purchasedAt: timestamp,
      recordedBy: 'user-a',
    };

    expect(historyCandidateTokens(record)).toEqual(
      expect.arrayContaining(['pao', 'acucar', 'mercado', 'central', 'compras', 'agosto']),
    );
  });
});
