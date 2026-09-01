import { vi } from 'vitest';

import type { AppList, Category, DomainTimestamp, ListMember, ListTemplate } from '@/shared/types';

import type { DuplicationSource, ListCollectionSnapshot, ListRepository } from '../application';
import type { DuplicateListItemSource, ListSummary } from '../domain';

export function testTimestamp(milliseconds = 1_700_000_000_000): DomainTimestamp {
  return {
    seconds: Math.floor(milliseconds / 1_000),
    nanoseconds: 0,
    toDate: () => new Date(milliseconds),
    toMillis: () => milliseconds,
  };
}

export function testList(overrides: Partial<AppList> = {}): AppList {
  const time = testTimestamp();
  return {
    id: 'list-a',
    name: 'Compras Agosto 2026',
    normalizedName: 'compras agosto 2026',
    type: 'shopping',
    ownerUid: 'user-a',
    status: 'active',
    sortMode: 'category',
    completedItemsBehavior: 'move_to_bottom',
    createdBy: 'user-a',
    updatedBy: 'user-a',
    createdAt: time,
    updatedAt: time,
    deletedAt: null,
    ...overrides,
  };
}

export function testListSummary(overrides: Partial<ListSummary> = {}): ListSummary {
  return {
    ...testList(overrides),
    currentUserRole: 'owner',
    itemCount: 3,
    completedItemCount: 1,
    estimatedTotalCents: 12_345,
    paidTotalCents: 4_500,
    memberCount: 1,
    ...overrides,
  };
}

export function testListItem(
  overrides: Partial<DuplicateListItemSource> = {},
): DuplicateListItemSource {
  const time = testTimestamp();
  return {
    id: 'item-a',
    listId: 'list-a',
    productKey: 'global:item-a',
    name: 'Arroz',
    normalizedName: 'arroz',
    completed: false,
    createdBy: 'user-a',
    updatedBy: 'user-a',
    createdAt: time,
    updatedAt: time,
    deletedAt: null,
    ...overrides,
  };
}

export function testCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: 'category-a',
    kind: 'list',
    source: 'personal',
    ownerUid: 'user-a',
    name: 'Casa',
    normalizedName: 'casa',
    archived: false,
    deletedAt: null,
    ...overrides,
  };
}

export function testMember(overrides: Partial<ListMember> = {}): ListMember {
  return {
    uid: 'user-a',
    role: 'owner',
    joinedAt: testTimestamp(),
    ...overrides,
  };
}

export function testListTemplate(overrides: Partial<ListTemplate> = {}): ListTemplate {
  return {
    id: 'monthly-shopping',
    name: 'Compras do mês',
    description: 'Uma lista de compras recorrentes organizada por categoria.',
    listType: 'shopping',
    suggestedSortMode: 'category',
    items: [
      {
        name: 'Arroz',
        categoryId: 'food',
        categoryNameSnapshot: 'Alimentos',
        quantity: 1,
      },
    ],
    ...overrides,
  };
}

export function collectionSnapshot(
  lists: readonly ListSummary[] = [],
  overrides: Partial<ListCollectionSnapshot> = {},
): ListCollectionSnapshot {
  return {
    lists,
    hasMore: false,
    fromCache: false,
    hasPendingWrites: false,
    ...overrides,
  };
}

export function testDuplicationSource(
  overrides: Partial<DuplicationSource> = {},
): DuplicationSource {
  return {
    list: testListSummary(),
    items: [testListItem()],
    members: [testMember()],
    ...overrides,
  };
}

export function createListRepositoryStub(overrides: Partial<ListRepository> = {}): ListRepository {
  const source = testDuplicationSource();
  const repository: ListRepository = {
    watchAccessibleLists: vi.fn<ListRepository['watchAccessibleLists']>((_input, observer) => {
      observer.next(collectionSnapshot());
      return () => undefined;
    }),
    watchList: vi.fn<ListRepository['watchList']>((_listId, observer) => {
      observer.next(null);
      return () => undefined;
    }),
    watchTrash: vi.fn<ListRepository['watchTrash']>((_actorUid, observer) => {
      observer.next(collectionSnapshot());
      return () => undefined;
    }),
    watchListCategories: vi.fn<ListRepository['watchListCategories']>((_actorUid, observer) => {
      observer.next({
        categories: [],
        fromCache: false,
        hasPendingWrites: false,
      });
      return () => undefined;
    }),
    createList: vi.fn<ListRepository['createList']>((command) =>
      Promise.resolve(
        testList({
          name: command.name,
          type: command.type,
          ownerUid: command.actorUid,
          createdBy: command.actorUid,
          updatedBy: command.actorUid,
          sortMode: command.sortMode ?? 'created_at',
        }),
      ),
    ),
    listTemplates: vi.fn<ListRepository['listTemplates']>(() => Promise.resolve([])),
    createListFromTemplate: vi.fn<ListRepository['createListFromTemplate']>((command) =>
      Promise.resolve(
        testList({
          id: 'templated-list',
          name: command.name,
          type: command.type,
          ownerUid: command.actorUid,
          createdBy: command.actorUid,
          updatedBy: command.actorUid,
          sortMode: command.sortMode ?? 'created_at',
        }),
      ),
    ),
    updateList: vi.fn<ListRepository['updateList']>(() => Promise.resolve()),
    changeListStatus: vi.fn<ListRepository['changeListStatus']>(() => Promise.resolve()),
    softDeleteList: vi.fn<ListRepository['softDeleteList']>(() => Promise.resolve()),
    prepareOwnedListForPurge: vi.fn<ListRepository['prepareOwnedListForPurge']>(() =>
      Promise.resolve(),
    ),
    restoreList: vi.fn<ListRepository['restoreList']>(() => Promise.resolve()),
    purgeList: vi.fn<ListRepository['purgeList']>((_command, onProgress) => {
      onProgress?.({ phase: 'list', deletedDocuments: 1, completed: true });
      return Promise.resolve();
    }),
    createListCategory: vi.fn<ListRepository['createListCategory']>((command) =>
      Promise.resolve(testCategory({ name: command.name, ownerUid: command.actorUid })),
    ),
    updateListCategory: vi.fn<ListRepository['updateListCategory']>(() => Promise.resolve()),
    reorderListCategories: vi.fn<ListRepository['reorderListCategories']>(() => Promise.resolve()),
    removePersonalCategory: vi.fn<ListRepository['removePersonalCategory']>(
      (_command, onProgress) => {
        onProgress?.({ phase: 'category', migratedReferences: 0, completed: true });
        return Promise.resolve();
      },
    ),
    loadDuplicationSource: vi.fn<ListRepository['loadDuplicationSource']>(() =>
      Promise.resolve(source),
    ),
    duplicateList: vi.fn<ListRepository['duplicateList']>((command) =>
      Promise.resolve(
        testList({
          id: 'duplicated-list',
          name: command.newName,
          ownerUid: command.actorUid,
          createdBy: command.actorUid,
          updatedBy: command.actorUid,
        }),
      ),
    ),
  };
  return Object.assign(repository, overrides);
}
