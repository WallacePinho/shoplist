import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { UiProvider } from '@/app/providers';
import { CatalogFeatureProvider } from '@/features/catalog';
import {
  catalogTestItem,
  catalogTestTimestamp,
  createCatalogUsageRepositoryStub,
  createGlobalCatalogReaderStub,
  createPersonalCatalogRepositoryStub,
} from '@/features/catalog/testing/catalogTestUtils';
import type { ListItemRepository } from '@/features/items';
import {
  createItemReferenceRepositoryStub,
  createListItemRepositoryStub,
} from '@/features/items/testing/itemRepositoryStubs';
import { listItemFixture } from '@/features/items/testing/itemTestUtils';
import { ItemFeatureProvider } from '@/features/items/ui/ItemFeatureProvider';
import {
  collectionSnapshot,
  createListRepositoryStub,
  testListSummary,
} from '@/features/lists/testing/listTestUtils';
import { ListFeatureProvider } from '@/features/lists/ui/ListFeatureProvider';

import { TrashPage } from './TrashPage';

describe('central trash', () => {
  it('aggregates list items and personal catalog entries with restore and confirmed purge', async () => {
    const user = userEvent.setup();
    const list = testListSummary({ id: 'list-a', name: 'Compras' });
    const deletedAt = catalogTestTimestamp(Date.now());
    const deletedItem = listItemFixture({
      id: 'rice',
      listId: list.id,
      name: 'Arroz removido',
      deletedAt,
    });
    const deletedCatalogItem = catalogTestItem({
      id: 'coffee',
      name: 'Café removido',
      deletedAt,
    });
    const restoreItem = vi.fn<ListItemRepository['restoreItem']>(() => Promise.resolve());
    const purgeItem = vi.fn<ListItemRepository['purgeItem']>(() => Promise.resolve());
    const itemRepository = createListItemRepositoryStub([deletedItem], {
      restoreItem,
      purgeItem,
    });
    const restoreDeletedItem = vi.fn(() => Promise.resolve());
    const purgeCatalogItem = vi.fn(() => Promise.resolve());
    const personalCatalog = createPersonalCatalogRepositoryStub({
      watchDeletedItems: (_input, observer) => {
        observer.next({
          items: [deletedCatalogItem],
          hasMore: false,
          fromCache: false,
          hasPendingWrites: false,
        });
        return () => undefined;
      },
      restoreDeletedItem,
      purgeItem: purgeCatalogItem,
    });
    const listRepository = createListRepositoryStub({
      watchAccessibleLists: (_input, observer) => {
        observer.next(collectionSnapshot([list]));
        return () => undefined;
      },
      watchTrash: (_actorUid, observer) => {
        observer.next(collectionSnapshot());
        return () => undefined;
      },
    });

    render(
      <UiProvider>
        <CatalogFeatureProvider
          actorUid="user-a"
          globalRepository={createGlobalCatalogReaderStub()}
          personalRepository={personalCatalog}
          usageRepository={createCatalogUsageRepositoryStub()}
        >
          <ListFeatureProvider actorUid="user-a" repository={listRepository}>
            <ItemFeatureProvider
              actorUid="user-a"
              globalCatalogRepository={createGlobalCatalogReaderStub()}
              listRepository={listRepository}
              personalCatalogRepository={personalCatalog}
              referenceRepository={createItemReferenceRepositoryStub()}
              repository={itemRepository}
              usageRepository={createCatalogUsageRepositoryStub()}
            >
              <TrashPage />
            </ItemFeatureProvider>
          </ListFeatureProvider>
        </CatalogFeatureProvider>
      </UiProvider>,
    );

    expect(await screen.findByText('Arroz removido')).toBeInTheDocument();
    expect(screen.getByText('Café removido')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Lista dos itens removidos' })).toHaveValue(
      'list-a',
    );

    const deleteButtons = screen.getAllByRole('button', { name: 'Excluir permanentemente' });
    await user.click(deleteButtons[0] as HTMLButtonElement);
    const dialog = screen.getByRole('alertdialog', { name: 'Excluir item permanentemente?' });
    expect(within(dialog).getByText(/não pode ser desfeita/u)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Excluir permanentemente' }));
    await waitFor(() =>
      expect(purgeItem).toHaveBeenCalledWith(
        expect.objectContaining({ actorUid: 'user-a', listId: 'list-a', itemId: 'rice' }),
      ),
    );

    const restoreButtons = screen.getAllByRole('button', { name: 'Restaurar' });
    await user.click(restoreButtons.at(-1) as HTMLButtonElement);
    await waitFor(() =>
      expect(restoreDeletedItem).toHaveBeenCalledWith({ actorUid: 'user-a', itemId: 'coffee' }),
    );
    expect(purgeCatalogItem).not.toHaveBeenCalled();
  });
});
