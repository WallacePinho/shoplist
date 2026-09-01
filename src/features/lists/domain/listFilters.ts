import type { AppList, ListRole, ListStatus } from '@/shared/types';
import { normalizeSearchText } from '@/shared/utils';

export type ListScope = 'all' | 'owned' | 'shared';
export type ListStatusFilter = 'current' | 'all' | ListStatus;
export type ListOrder = 'updated_desc' | 'created_desc' | 'name_asc';

export interface ListSummary extends AppList {
  readonly currentUserRole: ListRole;
  readonly itemCount?: number;
  readonly completedItemCount?: number;
  readonly estimatedTotalCents?: number;
  readonly paidTotalCents?: number;
  readonly memberCount?: number;
  readonly duplicationState?: 'copying' | 'ready';
  readonly duplicationSourceListId?: string;
  readonly duplicationExpectedItemCount?: number;
  readonly duplicationItemsCopied?: number;
}

export interface ListCollectionFilter {
  readonly scope: ListScope;
  readonly status: ListStatusFilter;
  readonly order: ListOrder;
  readonly query?: string;
}

export const DEFAULT_LIST_FILTER: Readonly<ListCollectionFilter> = Object.freeze({
  scope: 'all',
  status: 'current',
  order: 'updated_desc',
});

function matchesScope(list: ListSummary, scope: ListScope, actorUid: string): boolean {
  if (scope === 'owned') return list.ownerUid === actorUid;
  if (scope === 'shared') return list.ownerUid !== actorUid;
  return true;
}

function matchesStatus(list: ListSummary, status: ListStatusFilter): boolean {
  if (status === 'all') return true;
  if (status === 'current') return list.status !== 'archived';
  return list.status === status;
}

function compareTimestampsDescending(
  left: AppList,
  right: AppList,
  field: 'createdAt' | 'updatedAt',
) {
  return right[field].toMillis() - left[field].toMillis();
}

function compareLists(left: ListSummary, right: ListSummary, order: ListOrder): number {
  if (order === 'name_asc') {
    return left.name.localeCompare(right.name, 'pt-BR', { sensitivity: 'base' });
  }

  return compareTimestampsDescending(
    left,
    right,
    order === 'created_desc' ? 'createdAt' : 'updatedAt',
  );
}

/** Client-side refinement over the bounded set of memberships already loaded. */
export function filterAndSortLists(
  lists: readonly ListSummary[],
  actorUid: string,
  filter: ListCollectionFilter = DEFAULT_LIST_FILTER,
): ListSummary[] {
  const query = normalizeSearchText(filter.query ?? '');

  return lists
    .filter((list) => list.deletedAt == null)
    .filter((list) => matchesScope(list, filter.scope, actorUid))
    .filter((list) => matchesStatus(list, filter.status))
    .filter((list) => {
      if (query.length === 0) return true;
      return (
        list.normalizedName.includes(query) ||
        normalizeSearchText(list.description ?? '').includes(query) ||
        normalizeSearchText(list.categoryNameSnapshot ?? '').includes(query)
      );
    })
    .sort((left, right) => compareLists(left, right, filter.order));
}
