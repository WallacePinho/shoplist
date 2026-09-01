import type { ListItem } from '@/shared/types';

import { listItemFixture } from '../testing/itemTestUtils';
import type {
  CreateListItemCommand,
  ItemReferenceRepository,
  ListItemRepository,
  ReorderListItemsCommand,
  SetListItemCompletionCommand,
  UpdateListItemCommand,
} from './itemRepository';
import {
  ItemPermissionError,
  addStandaloneItemToList,
  buildReorderPositions,
  createPersonalItemCategory,
  createPersonalCatalogAndAddToList,
  removePersonalItemCategory,
  reorderPersonalItemCategories,
  setListItemCompleted,
  updateListItemDetails,
  updatePersonalItemCategory,
  updatePersonalTag,
  updatePersonalUnit,
} from './itemUseCases';
import { createItemReferenceRepositoryStub } from '../testing/itemRepositoryStubs';
import { createPersonalCatalogRepositoryStub } from '@/features/catalog/testing/catalogTestUtils';

class RecordingItemRepository implements ListItemRepository {
  createCommand: CreateListItemCommand | null = null;
  updateCommand: UpdateListItemCommand | null = null;
  completionCommand: SetListItemCompletionCommand | null = null;
  reorderCommand: ReorderListItemsCommand | null = null;

  watchItems() {
    return () => undefined;
  }

  createItem(command: CreateListItemCommand): Promise<ListItem> {
    this.createCommand = command;
    const { links, tags, ...content } = command.content;
    return Promise.resolve(
      listItemFixture({
        ...content,
        links: [...links],
        tags: [...tags],
        listId: command.listId,
      }),
    );
  }

  updateItem(command: UpdateListItemCommand): Promise<void> {
    this.updateCommand = command;
    return Promise.resolve();
  }

  setCompletion(command: SetListItemCompletionCommand): Promise<void> {
    this.completionCommand = command;
    return Promise.resolve();
  }

  softDeleteItem(): Promise<void> {
    return Promise.resolve();
  }

  restoreItem(): Promise<void> {
    return Promise.resolve();
  }

  purgeItem(): Promise<void> {
    return Promise.resolve();
  }

  reorderItems(command: ReorderListItemsCommand): Promise<void> {
    this.reorderCommand = command;
    return Promise.resolve();
  }
}

describe('item use cases', () => {
  it('creates a standalone item with explicit null catalog links and a lineage key', async () => {
    const repository = new RecordingItemRepository();
    await addStandaloneItemToList(repository, {
      actorUid: 'user-1',
      listId: 'list-1',
      listType: 'shopping',
      role: 'editor',
      values: { name: 'Café', sortOrder: 1_024 },
      lineageId: 'stable-id',
    });
    expect(repository.createCommand?.content).toMatchObject({
      productKey: 'lineage:stable-id',
      catalogSource: null,
      catalogItemId: null,
      normalizedName: 'cafe',
    });
  });

  it('delegates audited completion to the repository and prevents viewer writes', async () => {
    const repository = new RecordingItemRepository();
    const item = listItemFixture();
    await setListItemCompleted(repository, {
      actorUid: 'editor-1',
      listId: 'list-1',
      role: 'editor',
      item,
      completed: true,
    });
    expect(repository.completionCommand).toEqual({
      actorUid: 'editor-1',
      listId: 'list-1',
      itemId: 'item-1',
      itemNameSnapshot: 'Arroz',
      previousSummary: {
        completed: false,
        deleted: false,
        estimatedTotalCents: 0,
        paidTotalCents: 0,
      },
      completed: true,
    });
    await expect(
      setListItemCompleted(repository, {
        actorUid: 'viewer-1',
        listId: 'list-1',
        role: 'viewer',
        item,
        completed: true,
      }),
    ).rejects.toBeInstanceOf(ItemPermissionError);
  });

  it('creates a personal catalog entry before quick-adding its independent snapshot', async () => {
    const repository = new RecordingItemRepository();
    const personalCatalog = createPersonalCatalogRepositoryStub();
    const result = await createPersonalCatalogAndAddToList(
      { items: repository, personalCatalog },
      {
        actorUid: 'user-1',
        listId: 'list-1',
        role: 'owner',
        catalogValues: { name: 'Arroz japonês' },
        categories: [],
        sortOrder: 1_024,
      },
    );
    expect(result.catalogItem.source).toBe('personal');
    expect(repository.createCommand?.content).toMatchObject({
      productKey: 'personal:user-1:created-item',
      catalogSource: 'personal',
      catalogItemId: 'created-item',
      name: 'Arroz japonês',
    });
  });

  it('removes unsupported conditional fields through centralized capabilities', async () => {
    const repository = new RecordingItemRepository();
    await updateListItemDetails(repository, {
      actorUid: 'user-1',
      listId: 'list-1',
      listType: 'shopping',
      role: 'owner',
      item: listItemFixture(),
      values: {
        name: 'Arroz',
        targetPerson: 'Bel',
        wishlistStatus: 'planned',
        sortOrder: 1_024,
      },
    });
    expect(repository.updateCommand?.changes.targetPerson).toBeNull();
    expect(repository.updateCommand?.changes.wishlistStatus).toBeNull();
    expect(repository.updateCommand?.previousSummary).toEqual({
      completed: false,
      deleted: false,
      estimatedTotalCents: 0,
      paidTotalCents: 0,
    });
  });

  it('creates stable sparse positions and rejects duplicate ids', () => {
    expect(buildReorderPositions(['a', 'b'])).toEqual([
      { itemId: 'a', sortOrder: 1_024 },
      { itemId: 'b', sortOrder: 2_048 },
    ]);
    expect(() => buildReorderPositions(['a', 'a'])).toThrow(/duplicados/);
  });

  it('validates ownership before renaming private units and tags', async () => {
    const updateUnit = vi.fn(() => Promise.resolve());
    const updateTag = vi.fn(() => Promise.resolve());
    const references = createItemReferenceRepositoryStub({ updateUnit, updateTag });
    await updatePersonalUnit(
      references,
      'user-1',
      { id: 'unit-1', ownerUid: 'user-1' },
      { name: 'Fardo', abbreviation: 'fd' },
    );
    await updatePersonalTag(
      references,
      'user-1',
      {
        id: 'tag-1',
        ownerUid: 'user-1',
      },
      'Muito urgente',
    );
    expect(updateUnit).toHaveBeenCalledWith({
      actorUid: 'user-1',
      unitId: 'unit-1',
      name: 'Fardo',
      abbreviation: 'fd',
    });
    expect(updateTag).toHaveBeenCalledWith({
      actorUid: 'user-1',
      tagId: 'tag-1',
      name: 'Muito urgente',
    });
    await expect(
      updatePersonalUnit(
        references,
        'user-1',
        { id: 'foreign', ownerUid: 'user-2' },
        { name: 'Caixa', abbreviation: 'cx' },
      ),
    ).rejects.toBeInstanceOf(ItemPermissionError);
  });

  it('validates and delegates the full lifecycle of personal item categories', async () => {
    const defaultRepository = createItemReferenceRepositoryStub();
    const createItemCategory = vi.fn<ItemReferenceRepository['createItemCategory']>((command) =>
      defaultRepository.createItemCategory(command),
    );
    const updateItemCategory = vi.fn(() => Promise.resolve());
    const reorderItemCategories = vi.fn(() => Promise.resolve());
    const removeItemCategory = vi.fn(() => Promise.resolve());
    const repository = createItemReferenceRepositoryStub({
      createItemCategory,
      updateItemCategory,
      reorderItemCategories,
      removeItemCategory,
    });
    const source = {
      id: 'pantry',
      ownerUid: 'user-1',
      kind: 'item' as const,
      source: 'personal' as const,
      name: 'Despensa',
      normalizedName: 'despensa',
      sortOrder: 1,
      archived: false,
      deletedAt: null,
    };
    const replacement = {
      ...source,
      id: 'food',
      name: 'Alimentos',
      normalizedName: 'alimentos',
      sortOrder: 2,
    };

    await createPersonalItemCategory(repository, 'user-1', '  Bebidas  ');
    await updatePersonalItemCategory(repository, 'user-1', source, {
      name: 'Despensa seca',
      archived: true,
    });
    await reorderPersonalItemCategories(repository, 'user-1', [replacement, source]);
    await removePersonalItemCategory(repository, 'user-1', source, replacement);

    expect(createItemCategory).toHaveBeenCalledWith({ actorUid: 'user-1', name: 'Bebidas' });
    expect(updateItemCategory).toHaveBeenCalledWith({
      actorUid: 'user-1',
      categoryId: 'pantry',
      name: 'Despensa seca',
      archived: true,
      sortOrder: undefined,
    });
    expect(reorderItemCategories).toHaveBeenCalledWith({
      actorUid: 'user-1',
      orderedCategoryIds: ['food', 'pantry'],
    });
    expect(removeItemCategory).toHaveBeenCalledWith(
      {
        actorUid: 'user-1',
        categoryId: 'pantry',
        replacementCategoryId: 'food',
      },
      undefined,
    );
  });

  it('rejects foreign, global, duplicated and inactive item categories before persistence', async () => {
    const repository = createItemReferenceRepositoryStub();
    const source = {
      id: 'pantry',
      ownerUid: 'user-1',
      kind: 'item' as const,
      source: 'personal' as const,
      name: 'Despensa',
      normalizedName: 'despensa',
      archived: false,
      deletedAt: null,
    };

    await expect(
      updatePersonalItemCategory(
        repository,
        'user-1',
        { ...source, ownerUid: 'user-2' },
        {
          name: 'Inválida',
        },
      ),
    ).rejects.toBeInstanceOf(ItemPermissionError);
    await expect(
      updatePersonalItemCategory(
        repository,
        'user-1',
        { ...source, source: 'global' },
        {
          name: 'Inválida',
        },
      ),
    ).rejects.toBeInstanceOf(ItemPermissionError);
    await expect(
      reorderPersonalItemCategories(repository, 'user-1', [source, source]),
    ).rejects.toThrow(/repetidos/);
    await expect(
      removePersonalItemCategory(repository, 'user-1', source, {
        ...source,
        id: 'archived',
        archived: true,
      }),
    ).rejects.toThrow(/ativa/);
  });
});
