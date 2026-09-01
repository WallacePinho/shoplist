import {
  catalogItemMatchesQuery,
  deriveFrequentCatalogItems,
  filterCatalogItems,
  getCatalogRepositorySearchTerm,
} from './catalogFiltering';
import { catalogTestItem, catalogTestTimestamp } from '../testing/catalogTestUtils';

describe('catalog filtering', () => {
  it('matches accents, token prefixes, aliases, tags and units', () => {
    const item = catalogTestItem({
      name: 'Café Pilão 500g',
      normalizedName: 'cafe pilao 500g',
      aliases: ['café torrado', 'Pilão tradicional'],
      tags: ['Café da manhã'],
      defaultUnit: { name: 'pacote', abbreviation: 'pct' },
    });

    expect(catalogItemMatchesQuery(item, 'cafe pil')).toBe(true);
    expect(catalogItemMatchesQuery(item, 'torr')).toBe(true);
    expect(catalogItemMatchesQuery(item, 'manha pct')).toBe(true);
    expect(catalogItemMatchesQuery(item, 'soluvel')).toBe(false);
    expect(getCatalogRepositorySearchTerm('  Café   pilão ')).toBe('cafe');
  });

  it('applies tabs, category and archive semantics without exposing deleted items', () => {
    const global = catalogTestItem({ id: 'global', source: 'global', name: 'Arroz global' });
    const favorite = catalogTestItem({
      id: 'favorite',
      name: 'Arroz favorito',
      favorite: true,
    });
    const personal = catalogTestItem({ id: 'personal', name: 'Feijão', categoryId: 'graos' });
    const archived = catalogTestItem({ id: 'archived', name: 'Macarrão', archived: true });
    const deleted = catalogTestItem({
      id: 'deleted',
      name: 'Removido',
      deletedAt: catalogTestTimestamp(2_000),
    });

    expect(
      filterCatalogItems([global, favorite, personal, archived, deleted], {
        tab: 'favorites',
        archive: 'active',
        query: '',
        categoryId: null,
      }).map((item) => item.id),
    ).toEqual(['favorite']);
    expect(
      filterCatalogItems([global, favorite, personal, archived, deleted], {
        tab: 'personal',
        archive: 'active',
        query: '',
        categoryId: 'graos',
      }).map((item) => item.id),
    ).toEqual(['personal']);
    expect(
      filterCatalogItems([global, favorite, personal, archived, deleted], {
        tab: 'all',
        archive: 'archived',
        query: '',
        categoryId: null,
      }).map((item) => item.id),
    ).toEqual(['archived']);
  });

  it('derives frequent items from exact references and legacy name snapshots', () => {
    const riceGlobal = catalogTestItem({ id: 'rice', source: 'global', name: 'Arroz' });
    const ricePersonal = catalogTestItem({
      id: 'rice-brand',
      name: 'Arroz',
      favorite: true,
    });
    const beans = catalogTestItem({ id: 'beans', name: 'Feijão', normalizedName: 'feijao' });
    const milk = catalogTestItem({
      id: 'milk',
      source: 'global',
      name: 'Leite',
      normalizedName: 'leite',
    });

    const result = deriveFrequentCatalogItems(
      [riceGlobal, ricePersonal, beans, milk],
      [
        {
          catalogSource: 'global',
          catalogItemId: 'rice',
          itemNameSnapshot: 'Arroz',
          occurrenceCount: 2,
          lastUsedAt: catalogTestTimestamp(1_000),
        },
        {
          catalogSource: 'global',
          catalogItemId: 'rice',
          itemNameSnapshot: 'Arroz',
          occurrenceCount: 3,
          lastUsedAt: catalogTestTimestamp(3_000),
        },
        {
          itemNameSnapshot: 'Feijão',
          occurrenceCount: 4,
          lastUsedAt: catalogTestTimestamp(4_000),
        },
        {
          itemNameSnapshot: 'Leite',
          occurrenceCount: 0,
        },
      ],
    );

    expect(result.map(({ item, occurrenceCount }) => [item.id, occurrenceCount])).toEqual([
      ['rice', 5],
      ['beans', 4],
    ]);
    expect(() => deriveFrequentCatalogItems([], [], -1)).toThrow(RangeError);
  });
});
