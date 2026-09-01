import { listItemFixture } from '../testing/itemTestUtils';
import { DEFAULT_ITEM_FILTERS } from './itemTypes';
import {
  filterAndSortItems,
  groupListItems,
  moveItemByDirection,
  visibleItemsForCompletedBehavior,
} from './itemOrdering';

describe('item filtering, sorting and grouping', () => {
  const items = [
    listItemFixture({ id: 'banana', name: 'Banana', normalizedName: 'banana', sortOrder: 2_048 }),
    listItemFixture({
      id: 'soap',
      name: 'Sabonete',
      normalizedName: 'sabonete',
      categoryId: 'hygiene',
      categoryNameSnapshot: 'Higiene',
      completed: true,
      priority: 'high',
      tags: ['urgente'],
      estimatedTotalPriceCents: 500,
      sortOrder: 1_024,
    }),
  ];

  it('moves completed entries after pending entries by preference', () => {
    expect(
      filterAndSortItems(items, DEFAULT_ITEM_FILTERS, 'manual', 'move_to_bottom').map(
        (item) => item.id,
      ),
    ).toEqual(['banana', 'soap']);
    expect(
      filterAndSortItems(items, DEFAULT_ITEM_FILTERS, 'manual', 'keep_position').map(
        (item) => item.id,
      ),
    ).toEqual(['soap', 'banana']);
  });

  it('combines semantic filters and normalized search', () => {
    const filtered = filterAndSortItems(
      items,
      {
        ...DEFAULT_ITEM_FILTERS,
        query: 'higiene urgente',
        completion: 'completed',
        priority: 'high',
        minimumPriceCents: 400,
        maximumPriceCents: 600,
      },
      'alphabetical',
      'keep_position',
    );
    expect(filtered.map((item) => item.id)).toEqual(['soap']);
  });

  it('filters wishlist items by their optional status', () => {
    const wishlistItems = [
      listItemFixture({ id: 'wanted', wishlistStatus: 'wanted' }),
      listItemFixture({ id: 'planned', wishlistStatus: 'planned' }),
      listItemFixture({ id: 'without-status', wishlistStatus: null }),
    ];

    expect(
      filterAndSortItems(
        wishlistItems,
        { ...DEFAULT_ITEM_FILTERS, wishlistStatus: 'planned' },
        'priority',
        'keep_position',
      ).map((item) => item.id),
    ).toEqual(['planned']);
  });

  it('groups by durable category snapshots and puts uncategorized items last', () => {
    const groups = groupListItems(
      [...items, listItemFixture({ id: 'other', categoryId: null, categoryNameSnapshot: null })],
      'category',
      'none',
    );
    expect(groups.map((group) => group.label)).toEqual(['Alimentos', 'Higiene', 'Outros']);
  });

  it('collapses completed items while preserving an explicit expansion path', () => {
    expect(visibleItemsForCompletedBehavior(items, 'collapse', false)).toHaveLength(1);
    expect(visibleItemsForCompletedBehavior(items, 'collapse', true)).toHaveLength(2);
  });

  it('supports accessible directional reordering', () => {
    expect(moveItemByDirection(['a', 'b', 'c'], 'b', 'up')).toEqual(['b', 'a', 'c']);
    expect(moveItemByDirection(['a', 'b', 'c'], 'c', 'down')).toEqual(['a', 'b', 'c']);
  });
});
