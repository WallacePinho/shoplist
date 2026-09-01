import { describe, expect, it, vi } from 'vitest';

import type { ListRepository } from './listRepository';
import { createListRepositoryStub, testList, testListTemplate } from '../testing/listTestUtils';
import {
  changeListStatus,
  createList,
  createListFromTemplate,
  duplicateList,
  removePersonalCategory,
  reorderListCategories,
  softDeleteList,
  updateList,
} from './listUseCases';

describe('list use cases', () => {
  it('applies type defaults during creation and keeps money in cents', async () => {
    const createListMock = vi.fn<ListRepository['createList']>((command) =>
      Promise.resolve(testList({ name: command.name })),
    );
    const repository = createListRepositoryStub({ createList: createListMock });

    await createList(repository, 'user-a', {
      name: 'Compras',
      type: 'shopping',
      budgetCents: 70_000,
    });

    expect(createListMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUid: 'user-a',
        name: 'Compras',
        budgetCents: 70_000,
        sortMode: 'category',
        completedItemsBehavior: 'move_to_bottom',
      }),
    );
  });

  it('creates from an existing-type template and rejects a mismatched type', async () => {
    const template = testListTemplate();
    const createFromTemplateMock = vi.fn<ListRepository['createListFromTemplate']>(() =>
      Promise.resolve(testList()),
    );
    const repository = createListRepositoryStub({
      createListFromTemplate: createFromTemplateMock,
    });

    await createListFromTemplate(repository, 'user-a', template, {
      name: 'Compras de setembro',
      type: 'shopping',
    });

    expect(createFromTemplateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUid: 'user-a',
        templateId: template.id,
        type: 'shopping',
        sortMode: 'category',
      }),
    );
    await expect(
      createListFromTemplate(repository, 'user-a', template, {
        name: 'Tipo incompatível',
        type: 'gift',
      }),
    ).rejects.toThrow('não corresponde');
  });

  it('updates metadata without exposing type mutation', async () => {
    const updateListMock = vi.fn<ListRepository['updateList']>(() => Promise.resolve());
    const repository = createListRepositoryStub({ updateList: updateListMock });
    const current = testList({ type: 'gift', sortMode: 'created_at' });

    await updateList(repository, 'user-a', current, {
      name: 'Presentes de Natal',
      sortMode: 'priority',
    });

    expect(updateListMock).toHaveBeenCalledWith({
      actorUid: 'user-a',
      listId: current.id,
      changes: { name: 'Presentes de Natal', sortMode: 'priority' },
    });
  });

  it('prevents lifecycle changes while a list is in trash', async () => {
    const changeStatusMock = vi.fn<ListRepository['changeListStatus']>(() => Promise.resolve());
    const repository = createListRepositoryStub({ changeListStatus: changeStatusMock });
    const deleted = testList({ deletedAt: testList().createdAt });

    await expect(changeListStatus(repository, 'user-a', deleted, 'archived')).rejects.toThrow();
    expect(changeStatusMock).not.toHaveBeenCalled();
  });

  it('prevents metadata and lifecycle changes while a purchase session is active', async () => {
    const updateListMock = vi.fn<ListRepository['updateList']>(() => Promise.resolve());
    const changeStatusMock = vi.fn<ListRepository['changeListStatus']>(() => Promise.resolve());
    const repository = createListRepositoryStub({
      updateList: updateListMock,
      changeListStatus: changeStatusMock,
    });
    const activePurchase = testList({ activePurchaseSessionId: 'session-a' });

    await expect(
      updateList(repository, 'user-a', activePurchase, { name: 'Outro nome' }),
    ).rejects.toThrow(/compra em andamento/u);
    await expect(
      changeListStatus(repository, 'user-a', activePurchase, 'completed'),
    ).rejects.toThrow(/compra em andamento/u);
    expect(() => softDeleteList(repository, 'user-a', activePurchase)).toThrow(
      /compra em andamento/u,
    );
    expect(updateListMock).not.toHaveBeenCalled();
    expect(changeStatusMock).not.toHaveBeenCalled();
  });

  it('normalizes the selective duplication command and preserves its retry key', async () => {
    const duplicateListMock = vi.fn<ListRepository['duplicateList']>(() =>
      Promise.resolve(testList()),
    );
    const repository = createListRepositoryStub({
      duplicateList: duplicateListMock,
    });

    await duplicateList(repository, {
      actorUid: 'user-a',
      operationId: '11111111-1111-4111-8111-111111111111',
      sourceListId: 'list-a',
      newName: 'Compras Setembro 2026',
      selectedItemIds: ['available', 'available'],
      copyMembers: false,
    });

    expect(duplicateListMock).toHaveBeenCalledWith(
      expect.objectContaining({
        selectedItemIds: ['available'],
        copyMembers: false,
        operationId: '11111111-1111-4111-8111-111111111111',
      }),
    );
    await expect(
      duplicateList(repository, {
        actorUid: 'user-a',
        operationId: '22222222-2222-4222-8222-222222222222',
        sourceListId: 'list-a',
        newName: 'Inválida',
        selectedItemIds: [''],
        copyMembers: false,
      }),
    ).rejects.toThrow();
  });

  it('requires unique category ids for atomic reordering', async () => {
    const reorderMock = vi.fn<ListRepository['reorderListCategories']>(() => Promise.resolve());
    const repository = createListRepositoryStub({ reorderListCategories: reorderMock });
    await expect(reorderListCategories(repository, 'user-a', ['one', 'one'])).rejects.toThrow(
      'repetidos',
    );
    await reorderListCategories(repository, 'user-a', ['one', 'two']);
    expect(reorderMock).toHaveBeenCalledWith({
      actorUid: 'user-a',
      orderedCategoryIds: ['one', 'two'],
    });
  });

  it('requires a distinct category migration target and forwards progress', async () => {
    const progress = vi.fn();
    const removeMock = vi.fn<ListRepository['removePersonalCategory']>((_command, onProgress) => {
      onProgress?.({ phase: 'lists', migratedReferences: 2, completed: false });
      return Promise.resolve();
    });
    const repository = createListRepositoryStub({ removePersonalCategory: removeMock });

    await expect(removePersonalCategory(repository, 'user-a', 'source', 'source')).rejects.toThrow(
      'diferente',
    );
    await removePersonalCategory(repository, 'user-a', 'source', 'replacement', progress);
    expect(removeMock).toHaveBeenCalledWith(
      {
        actorUid: 'user-a',
        categoryId: 'source',
        replacementCategoryId: 'replacement',
      },
      progress,
    );
    expect(progress).toHaveBeenCalledWith({
      phase: 'lists',
      migratedReferences: 2,
      completed: false,
    });
  });
});
