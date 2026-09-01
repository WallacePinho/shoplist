import type { CompletedItemsBehavior, ListItem, SortMode } from '@/shared/types';
import { normalizeSearchText } from '@/shared/utils';

import {
  UNCATEGORIZED_FILTER_ID,
  type ItemFilters,
  type ItemGroup,
  type ItemGroupMode,
} from './itemTypes';
import { getDisplayItemPrice } from './itemPricing';

const PRIORITY_ORDER = Object.freeze({ high: 0, medium: 1, low: 2 } as const);

function compareNullableText(left: string | null | undefined, right: string | null | undefined) {
  return (left ?? '').localeCompare(right ?? '', 'pt-BR', { sensitivity: 'base' });
}

function compareBase(left: ListItem, right: ListItem, sortMode: SortMode): number {
  if (sortMode === 'alphabetical') {
    return (
      compareNullableText(left.normalizedName, right.normalizedName) ||
      left.id.localeCompare(right.id)
    );
  }
  if (sortMode === 'created_at') {
    return (
      left.createdAt.toMillis() - right.createdAt.toMillis() || left.id.localeCompare(right.id)
    );
  }
  if (sortMode === 'priority') {
    const leftPriority = left.priority == null ? 3 : PRIORITY_ORDER[left.priority];
    const rightPriority = right.priority == null ? 3 : PRIORITY_ORDER[right.priority];
    return (
      leftPriority - rightPriority || compareNullableText(left.normalizedName, right.normalizedName)
    );
  }
  if (sortMode === 'manual') {
    return (left.sortOrder ?? 0) - (right.sortOrder ?? 0) || left.id.localeCompare(right.id);
  }
  return (
    compareNullableText(left.categoryNameSnapshot, right.categoryNameSnapshot) ||
    compareNullableText(left.normalizedName, right.normalizedName) ||
    left.id.localeCompare(right.id)
  );
}

function matchesFilter(item: ListItem, filters: ItemFilters): boolean {
  const query = normalizeSearchText(filters.query);
  if (query.length > 0) {
    const searchable = normalizeSearchText(
      [
        item.name,
        item.categoryNameSnapshot ?? '',
        item.notes ?? '',
        item.targetPerson ?? '',
        item.storeNameSnapshot ?? '',
        ...(item.tags ?? []),
      ].join(' '),
    );
    if (!searchable.includes(query)) return false;
  }
  if (filters.completion === 'pending' && item.completed) return false;
  if (filters.completion === 'completed' && !item.completed) return false;
  if (
    filters.categoryId !== null &&
    (filters.categoryId === UNCATEGORIZED_FILTER_ID
      ? item.categoryId != null
      : (item.categoryId ?? '') !== filters.categoryId)
  ) {
    return false;
  }
  if (filters.priority !== null && item.priority !== filters.priority) return false;
  if (filters.wishlistStatus !== null && item.wishlistStatus !== filters.wishlistStatus) {
    return false;
  }
  if (
    filters.tag !== null &&
    !(item.tags ?? []).some(
      (tag) => normalizeSearchText(tag) === normalizeSearchText(filters.tag ?? ''),
    )
  ) {
    return false;
  }
  if (
    filters.targetPerson !== null &&
    normalizeSearchText(item.targetPerson ?? '') !== normalizeSearchText(filters.targetPerson)
  ) {
    return false;
  }
  if (filters.storeId !== null) {
    const storeKey =
      item.storeOverrideId ??
      (item.storeNameSnapshot == null
        ? ''
        : `snapshot:${normalizeSearchText(item.storeNameSnapshot)}`);
    if (storeKey !== filters.storeId) return false;
  }
  const price = getDisplayItemPrice(item)?.cents ?? null;
  if (filters.minimumPriceCents !== null && (price === null || price < filters.minimumPriceCents)) {
    return false;
  }
  if (filters.maximumPriceCents !== null && (price === null || price > filters.maximumPriceCents)) {
    return false;
  }
  return true;
}

export function filterAndSortItems(
  items: readonly ListItem[],
  filters: ItemFilters,
  sortMode: SortMode,
  completedBehavior: CompletedItemsBehavior,
): ListItem[] {
  return items
    .filter((item) => item.deletedAt == null)
    .filter((item) => matchesFilter(item, filters))
    .sort((left, right) => {
      if (completedBehavior === 'move_to_bottom' && left.completed !== right.completed) {
        return left.completed ? 1 : -1;
      }
      return compareBase(left, right, sortMode);
    });
}

export function visibleItemsForCompletedBehavior(
  items: readonly ListItem[],
  behavior: CompletedItemsBehavior,
  completedExpanded: boolean,
): readonly ListItem[] {
  if (behavior !== 'collapse' || completedExpanded) return items;
  return items.filter((item) => !item.completed);
}

function groupingValue(item: ListItem, mode: Exclude<ItemGroupMode, 'auto' | 'none'>) {
  if (mode === 'target_person') {
    return {
      key: normalizeSearchText(item.targetPerson ?? '') || '__none__',
      label: item.targetPerson?.trim() || 'Sem pessoa definida',
    };
  }
  return {
    key:
      item.categoryId ??
      `snapshot:${normalizeSearchText(item.categoryNameSnapshot ?? '') || 'other'}`,
    label: item.categoryNameSnapshot?.trim() || 'Outros',
  };
}

export function groupListItems(
  items: readonly ListItem[],
  requestedMode: ItemGroupMode,
  automaticMode: 'category' | 'target_person' | 'none',
): readonly ItemGroup[] {
  const mode = requestedMode === 'auto' ? automaticMode : requestedMode;
  if (mode === 'none') return [{ key: '__all__', label: '', items }];

  const groups = new Map<string, { label: string; items: ListItem[] }>();
  for (const item of items) {
    const value = groupingValue(item, mode);
    const group = groups.get(value.key) ?? { label: value.label, items: [] };
    group.items.push(item);
    groups.set(value.key, group);
  }
  return [...groups.entries()]
    .map(([key, value]) => ({ key, label: value.label, items: value.items }))
    .sort((left, right) => {
      const leftLast = left.key === '__none__' || left.label === 'Outros';
      const rightLast = right.key === '__none__' || right.label === 'Outros';
      if (leftLast !== rightLast) return leftLast ? 1 : -1;
      return left.label.localeCompare(right.label, 'pt-BR', { sensitivity: 'base' });
    });
}

export type MoveDirection = 'up' | 'down';

export function moveItemByDirection(
  orderedItemIds: readonly string[],
  itemId: string,
  direction: MoveDirection,
): readonly string[] {
  const currentIndex = orderedItemIds.indexOf(itemId);
  if (currentIndex < 0) throw new Error('O item não pertence à ordenação atual.');
  const targetIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
  if (targetIndex < 0 || targetIndex >= orderedItemIds.length) return [...orderedItemIds];
  const result = [...orderedItemIds];
  const target = result[targetIndex];
  if (target === undefined) return result;
  result[targetIndex] = itemId;
  result[currentIndex] = target;
  return result;
}
