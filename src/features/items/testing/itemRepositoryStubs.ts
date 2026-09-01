import { vi } from 'vitest';

import type { Category, ListItem, PersonalTag, Unit } from '@/shared/types';

import type {
  ItemReferenceRepository,
  ListItemRepository,
  ListItemsSnapshot,
} from '../application';
import { listItemFixture, timestamp } from './itemTestUtils';

export function itemSnapshot(
  items: readonly ListItem[] = [],
  overrides: Partial<ListItemsSnapshot> = {},
): ListItemsSnapshot {
  return {
    items,
    fromCache: false,
    hasPendingWrites: false,
    ...overrides,
  };
}

export function createListItemRepositoryStub(
  items: readonly ListItem[] = [],
  overrides: Partial<ListItemRepository> = {},
): ListItemRepository {
  return {
    watchItems: vi.fn<ListItemRepository['watchItems']>((_input, observer) => {
      observer.next(itemSnapshot(items));
      return () => undefined;
    }),
    createItem: vi.fn<ListItemRepository['createItem']>((command) => {
      const { links, tags, ...content } = command.content;
      return Promise.resolve(
        listItemFixture({
          ...content,
          id: 'created-list-item',
          listId: command.listId,
          createdBy: command.actorUid,
          updatedBy: command.actorUid,
          links: [...links],
          tags: [...tags],
        }),
      );
    }),
    updateItem: vi.fn<ListItemRepository['updateItem']>(() => Promise.resolve()),
    setCompletion: vi.fn<ListItemRepository['setCompletion']>(() => Promise.resolve()),
    softDeleteItem: vi.fn<ListItemRepository['softDeleteItem']>(() => Promise.resolve()),
    restoreItem: vi.fn<ListItemRepository['restoreItem']>(() => Promise.resolve()),
    purgeItem: vi.fn<ListItemRepository['purgeItem']>(() => Promise.resolve()),
    reorderItems: vi.fn<ListItemRepository['reorderItems']>(() => Promise.resolve()),
    ...overrides,
  };
}

function unitFixture(overrides: Partial<Unit> = {}): Unit {
  return {
    id: 'unit-created',
    ownerUid: 'user-a',
    name: 'fardo',
    normalizedName: 'fardo',
    abbreviation: 'fd',
    isCustom: true,
    archived: false,
    deletedAt: null,
    createdAt: timestamp(1_000),
    updatedAt: timestamp(1_000),
    ...overrides,
  };
}

function tagFixture(overrides: Partial<PersonalTag> = {}): PersonalTag {
  return {
    id: 'tag-created',
    ownerUid: 'user-a',
    name: 'urgente',
    normalizedName: 'urgente',
    archived: false,
    deletedAt: null,
    createdAt: timestamp(1_000),
    updatedAt: timestamp(1_000),
    ...overrides,
  };
}

function categoryFixture(overrides: Partial<Category> = {}): Category {
  return {
    id: 'category-created',
    ownerUid: 'user-a',
    kind: 'item',
    source: 'personal',
    name: 'Despensa',
    normalizedName: 'despensa',
    sortOrder: 1,
    archived: false,
    deletedAt: null,
    createdAt: timestamp(1_000),
    updatedAt: timestamp(1_000),
    ...overrides,
  };
}

export function createItemReferenceRepositoryStub(
  overrides: Partial<ItemReferenceRepository> = {},
): ItemReferenceRepository {
  return {
    createItemCategory: vi.fn<ItemReferenceRepository['createItemCategory']>((command) =>
      Promise.resolve(
        categoryFixture({
          ownerUid: command.actorUid,
          name: command.name,
          normalizedName: command.name.toLocaleLowerCase('pt-BR'),
        }),
      ),
    ),
    updateItemCategory: vi.fn<ItemReferenceRepository['updateItemCategory']>(() =>
      Promise.resolve(),
    ),
    reorderItemCategories: vi.fn<ItemReferenceRepository['reorderItemCategories']>(() =>
      Promise.resolve(),
    ),
    removeItemCategory: vi.fn<ItemReferenceRepository['removeItemCategory']>(() =>
      Promise.resolve(),
    ),
    createUnit: vi.fn<ItemReferenceRepository['createUnit']>((command) =>
      Promise.resolve(
        unitFixture({
          ownerUid: command.actorUid,
          name: command.name,
          normalizedName: command.name.toLocaleLowerCase('pt-BR'),
          abbreviation: command.abbreviation,
        }),
      ),
    ),
    updateUnit: vi.fn<ItemReferenceRepository['updateUnit']>(() => Promise.resolve()),
    setUnitArchived: vi.fn<ItemReferenceRepository['setUnitArchived']>(() => Promise.resolve()),
    softDeleteUnit: vi.fn<ItemReferenceRepository['softDeleteUnit']>(() => Promise.resolve()),
    restoreUnit: vi.fn<ItemReferenceRepository['restoreUnit']>(() => Promise.resolve()),
    createTag: vi.fn<ItemReferenceRepository['createTag']>((command) =>
      Promise.resolve(
        tagFixture({
          ownerUid: command.actorUid,
          name: command.name,
          normalizedName: command.name.toLocaleLowerCase('pt-BR'),
        }),
      ),
    ),
    updateTag: vi.fn<ItemReferenceRepository['updateTag']>(() => Promise.resolve()),
    setTagArchived: vi.fn<ItemReferenceRepository['setTagArchived']>(() => Promise.resolve()),
    softDeleteTag: vi.fn<ItemReferenceRepository['softDeleteTag']>(() => Promise.resolve()),
    restoreTag: vi.fn<ItemReferenceRepository['restoreTag']>(() => Promise.resolve()),
    ...overrides,
  };
}
