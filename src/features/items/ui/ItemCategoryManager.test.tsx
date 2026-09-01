import { render, screen, waitFor, waitForElementToBeRemoved, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { UiProvider } from '@/app/providers';
import {
  createGlobalCatalogReaderStub,
  createPersonalCatalogRepositoryStub,
} from '@/features/catalog/testing/catalogTestUtils';
import { createListRepositoryStub } from '@/features/lists/testing/listTestUtils';
import type { Category } from '@/shared/types';

import type { ItemReferenceRepository } from '../application';
import {
  createItemReferenceRepositoryStub,
  createListItemRepositoryStub,
} from '../testing/itemRepositoryStubs';
import { ItemFeatureProvider } from './ItemFeatureProvider';
import { ItemCategoryManager } from './ItemCategoryManager';

function category(overrides: Partial<Category> = {}): Category {
  return {
    id: 'pantry',
    ownerUid: 'user-a',
    kind: 'item',
    source: 'personal',
    name: 'Despensa',
    normalizedName: 'despensa',
    sortOrder: 1,
    archived: false,
    deletedAt: null,
    ...overrides,
  };
}

function renderManager(
  categories: readonly Category[],
  referenceRepository: ItemReferenceRepository,
) {
  return render(
    <UiProvider>
      <ItemFeatureProvider
        actorUid="user-a"
        globalCatalogRepository={createGlobalCatalogReaderStub()}
        listRepository={createListRepositoryStub()}
        personalCatalogRepository={createPersonalCatalogRepositoryStub()}
        referenceRepository={referenceRepository}
        repository={createListItemRepositoryStub()}
      >
        <ItemCategoryManager categories={categories} />
      </ItemFeatureProvider>
    </UiProvider>,
  );
}

describe('ItemCategoryManager', () => {
  it('creates, renames, archives and reorders personal item categories', async () => {
    const user = userEvent.setup();
    const defaultRepository = createItemReferenceRepositoryStub();
    const createItemCategory = vi.fn<ItemReferenceRepository['createItemCategory']>((command) =>
      defaultRepository.createItemCategory(command),
    );
    const updateItemCategory = vi.fn(() => Promise.resolve());
    const reorderItemCategories = vi.fn(() => Promise.resolve());
    const repository = createItemReferenceRepositoryStub({
      createItemCategory,
      updateItemCategory,
      reorderItemCategories,
    });
    const pantry = category();
    const drinks = category({
      id: 'drinks',
      name: 'Bebidas',
      normalizedName: 'bebidas',
      sortOrder: 2,
    });
    renderManager([pantry, drinks], repository);

    await user.type(
      screen.getByRole('textbox', { name: 'Nome da nova categoria de item' }),
      'Padaria',
    );
    await user.click(screen.getByRole('button', { name: 'Criar categoria' }));
    expect(createItemCategory).toHaveBeenCalledWith({ actorUid: 'user-a', name: 'Padaria' });

    await user.click(screen.getByRole('button', { name: 'Renomear categoria Despensa' }));
    const renameInput = screen.getByRole('textbox', { name: 'Renomear Despensa' });
    await user.clear(renameInput);
    await user.type(renameInput, 'Despensa seca');
    await user.click(screen.getByRole('button', { name: 'Salvar nome da categoria de item' }));
    expect(updateItemCategory).toHaveBeenCalledWith({
      actorUid: 'user-a',
      categoryId: 'pantry',
      name: 'Despensa seca',
      archived: undefined,
      sortOrder: undefined,
    });

    await user.click(screen.getByRole('button', { name: 'Arquivar categoria Despensa' }));
    expect(updateItemCategory).toHaveBeenLastCalledWith({
      actorUid: 'user-a',
      categoryId: 'pantry',
      name: 'Despensa',
      archived: true,
      sortOrder: undefined,
    });

    await user.click(screen.getByRole('button', { name: 'Mover Bebidas para cima' }));
    expect(reorderItemCategories).toHaveBeenCalledWith({
      actorUid: 'user-a',
      orderedCategoryIds: ['drinks', 'pantry'],
    });
  });

  it('requires an explicit destination and preserves items/history while removing', async () => {
    const user = userEvent.setup();
    const removeItemCategory = vi.fn<ItemReferenceRepository['removeItemCategory']>(
      (_command, onProgress) => {
        onProgress?.({
          phase: 'items',
          migratedReferences: 2,
          completed: false,
        });
        return Promise.resolve();
      },
    );
    const repository = createItemReferenceRepositoryStub({ removeItemCategory });
    const pantry = category();
    const food = category({
      id: 'food',
      name: 'Alimentos',
      normalizedName: 'alimentos',
      sortOrder: 2,
    });
    renderManager([pantry, food], repository);

    await user.click(screen.getByRole('button', { name: 'Remover categoria Despensa' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(/Itens e históricos nunca serão excluídos/),
    ).toBeInTheDocument();
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Destino dos itens da categoria' }),
      'food',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Remover categoria' }));

    await waitFor(() =>
      expect(removeItemCategory).toHaveBeenCalledWith(
        {
          actorUid: 'user-a',
          categoryId: 'pantry',
          replacementCategoryId: 'food',
        },
        expect.any(Function),
      ),
    );
    await waitForElementToBeRemoved(dialog);
  });
});
