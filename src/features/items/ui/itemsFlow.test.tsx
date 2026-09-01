import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { UiProvider } from '@/app/providers';
import {
  catalogTestCategory,
  catalogTestItem,
  catalogTestTimestamp,
  createCatalogUsageRepositoryStub,
  createGlobalCatalogReaderStub,
  createPersonalCatalogRepositoryStub,
} from '@/features/catalog/testing/catalogTestUtils';
import { createListRepositoryStub, testListSummary } from '@/features/lists/testing/listTestUtils';

import type { ListItemRepository } from '../application';
import {
  createItemReferenceRepositoryStub,
  createListItemRepositoryStub,
} from '../testing/itemRepositoryStubs';
import { listItemFixture } from '../testing/itemTestUtils';
import { ItemFeatureProvider } from './ItemFeatureProvider';
import { itemToaster } from './itemToaster';
import { ListItemsPanel } from './ListItemsPanel';

class PointerEventStub extends MouseEvent {}

beforeAll(() => {
  Object.defineProperty(window, 'PointerEvent', {
    configurable: true,
    value: PointerEventStub,
  });
});

afterEach(() => {
  act(() => itemToaster.remove());
});

function renderItems(
  repository: ListItemRepository,
  list = testListSummary({ id: 'list-1' }),
  referenceRepository = createItemReferenceRepositoryStub(),
) {
  const personalCatalog = createPersonalCatalogRepositoryStub({
    watchItems: (_input, observer) => {
      observer.next({
        items: [
          catalogTestItem({
            id: 'coffee',
            name: 'Café Pilão',
            normalizedName: 'cafe pilao',
            favorite: true,
          }),
        ],
        hasMore: false,
        fromCache: false,
        hasPendingWrites: false,
      });
      return () => undefined;
    },
    watchReferenceData: (_actorUid, observer) => {
      observer.next({
        data: {
          personalCategories: [],
          personalUnits: [
            {
              id: 'bundle',
              ownerUid: 'user-a',
              name: 'fardo',
              normalizedName: 'fardo',
              abbreviation: 'fd',
              isCustom: true,
              archived: false,
              deletedAt: null,
              createdAt: catalogTestTimestamp(1_000),
              updatedAt: catalogTestTimestamp(1_000),
            },
          ],
          personalTags: [
            {
              id: 'urgent',
              ownerUid: 'user-a',
              name: 'urgente',
              normalizedName: 'urgente',
              archived: false,
              deletedAt: null,
              createdAt: catalogTestTimestamp(1_000),
              updatedAt: catalogTestTimestamp(1_000),
            },
          ],
        },
        fromCache: false,
        hasPendingWrites: false,
      });
      return () => undefined;
    },
  });
  const globalCatalog = createGlobalCatalogReaderStub(
    [
      catalogTestItem({
        id: 'rice',
        source: 'global',
        name: 'Arroz',
        normalizedName: 'arroz',
      }),
    ],
    [catalogTestCategory()],
  );

  return {
    referenceRepository,
    ...render(
      <UiProvider>
        <ItemFeatureProvider
          actorUid="user-a"
          globalCatalogRepository={globalCatalog}
          listRepository={createListRepositoryStub()}
          personalCatalogRepository={personalCatalog}
          referenceRepository={referenceRepository}
          repository={repository}
          usageRepository={createCatalogUsageRepositoryStub()}
        >
          <ListItemsPanel list={list} />
        </ItemFeatureProvider>
      </UiProvider>,
    ),
  };
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });
  return { promise, reject, resolve } as const;
}

describe('item UI flows', () => {
  it('quick-adds a global catalog result with durable explicit identity', async () => {
    const user = userEvent.setup();
    const createItem = vi.fn<ListItemRepository['createItem']>((command) =>
      Promise.resolve(
        listItemFixture({
          ...command.content,
          id: 'new-rice',
          listId: command.listId,
          tags: [...command.content.tags],
          links: [...command.content.links],
        }),
      ),
    );
    renderItems(createListItemRepositoryStub([], { createItem }));

    const input = await screen.findByRole('textbox', { name: 'Adicionar item' });
    await user.click(input);
    await user.type(input, 'arr');
    await user.click(
      await screen.findByRole('option', { name: 'Adicionar Arroz, catálogo global' }),
    );

    const createCommand = createItem.mock.calls[0]?.[0];
    expect(createCommand).toMatchObject({ actorUid: 'user-a', listId: 'list-1' });
    expect(createCommand?.content).toMatchObject({
      productKey: 'global:rice',
      catalogSource: 'global',
      catalogItemId: 'rice',
      tags: [],
      categoryNameSnapshot: 'Alimentos',
    });
  });

  it('marks an item through the audited completion command and protects viewers', async () => {
    const user = userEvent.setup();
    const setCompletion = vi.fn<ListItemRepository['setCompletion']>(() => Promise.resolve());
    const item = listItemFixture();
    const repository = createListItemRepositoryStub([item], { setCompletion });
    const { unmount } = renderItems(repository);

    await user.click(await screen.findByRole('checkbox', { name: 'Concluir Arroz' }));
    expect(setCompletion).toHaveBeenCalledWith({
      actorUid: 'user-a',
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

    unmount();
    renderItems(repository, testListSummary({ id: 'list-1', currentUserRole: 'viewer' }));
    expect(await screen.findByRole('checkbox', { name: 'Concluir Arroz' })).toBeDisabled();
    expect(screen.getByRole('textbox', { name: 'Adicionar item' })).toBeDisabled();
  });

  it('debounces details autosave and preserves conditional wishlist fields', async () => {
    const user = userEvent.setup();
    const updateItem = vi.fn<ListItemRepository['updateItem']>(() => Promise.resolve());
    renderItems(
      createListItemRepositoryStub([listItemFixture()], { updateItem }),
      testListSummary({ id: 'list-1', type: 'wishlist', sortMode: 'priority' }),
    );

    await user.click((await screen.findByText('Arroz')).closest('button') as HTMLButtonElement);
    const notes = await screen.findByRole('textbox', { name: 'Observações' });
    fireEvent.change(notes, { target: { value: 'Comprar na promoção' } });
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Status da wishlist' }),
      'planned',
    );

    await waitFor(() => expect(updateItem).toHaveBeenCalled(), { timeout: 2_500 });
    const updateCommand = updateItem.mock.calls.at(-1)?.[0];
    expect(updateCommand).toMatchObject({ actorUid: 'user-a', itemId: 'item-1' });
    expect(updateCommand?.changes).toMatchObject({
      notes: 'Comprar na promoção',
      wishlistStatus: 'planned',
    });
  });

  it('filters a wishlist by its optional status without exposing the control to other types', async () => {
    const user = userEvent.setup();
    const repository = createListItemRepositoryStub([
      listItemFixture({
        id: 'planned',
        name: 'Notebook',
        normalizedName: 'notebook',
        wishlistStatus: 'planned',
      }),
      listItemFixture({
        id: 'wanted',
        name: 'Fone',
        normalizedName: 'fone',
        wishlistStatus: 'wanted',
      }),
    ]);
    const rendered = renderItems(
      repository,
      testListSummary({ id: 'list-1', type: 'wishlist', sortMode: 'priority' }),
    );

    await user.click(await screen.findByRole('button', { name: 'Filtros' }));
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Status da wishlist' }),
      'planned',
    );
    expect(screen.getByText('Notebook')).toBeInTheDocument();
    expect(screen.queryByText('Fone')).not.toBeInTheDocument();

    rendered.unmount();
    renderItems(repository, testListSummary({ id: 'list-1', type: 'generic' }));
    await user.click(await screen.findByRole('button', { name: 'Filtros' }));
    expect(screen.queryByRole('combobox', { name: 'Status da wishlist' })).not.toBeInTheDocument();
  });

  it('offers accessible manual move controls and persists sparse positions', async () => {
    const user = userEvent.setup();
    const reorderItems = vi.fn<ListItemRepository['reorderItems']>(() => Promise.resolve());
    renderItems(
      createListItemRepositoryStub(
        [
          listItemFixture({ id: 'rice', sortOrder: 1_024 }),
          listItemFixture({
            id: 'beans',
            name: 'Feijão',
            normalizedName: 'feijao',
            sortOrder: 2_048,
          }),
        ],
        { reorderItems },
      ),
      testListSummary({ id: 'list-1', sortMode: 'manual' }),
    );

    await user.click(await screen.findByRole('button', { name: 'Mover Feijão para cima' }));
    expect(reorderItems).toHaveBeenCalledWith({
      actorUid: 'user-a',
      listId: 'list-1',
      positions: [
        { itemId: 'beans', sortOrder: 1_024 },
        { itemId: 'rice', sortOrder: 2_048 },
      ],
    });
    expect(screen.getByRole('button', { name: 'Reordenar Arroz' })).toBeInTheDocument();
  });

  it('manages private tags and restores soft-deleted list items from visible UI', async () => {
    const user = userEvent.setup();
    const restoreItem = vi.fn<ListItemRepository['restoreItem']>(() => Promise.resolve());
    const createTag = vi.fn(() =>
      Promise.resolve({
        id: 'favorite',
        ownerUid: 'user-a',
        name: 'favorito',
        normalizedName: 'favorito',
        archived: false,
        deletedAt: null,
        createdAt: catalogTestTimestamp(1_000),
        updatedAt: catalogTestTimestamp(1_000),
      }),
    );
    const referenceRepository = createItemReferenceRepositoryStub({ createTag });
    renderItems(
      createListItemRepositoryStub([listItemFixture({ deletedAt: catalogTestTimestamp(2_000) })], {
        restoreItem,
      }),
      testListSummary({ id: 'list-1' }),
      referenceRepository,
    );

    await user.click(await screen.findByRole('button', { name: 'Itens removidos (1)' }));
    await user.click(screen.getByRole('button', { name: 'Restaurar' }));
    expect(restoreItem).toHaveBeenCalledWith({
      actorUid: 'user-a',
      listId: 'list-1',
      itemId: 'item-1',
      itemNameSnapshot: 'Arroz',
      previousSummary: {
        completed: false,
        deleted: true,
        estimatedTotalCents: 0,
        paidTotalCents: 0,
      },
    });

    await user.click(screen.getByRole('button', { name: 'Unidades e tags' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Tags' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Nome da tag' }), 'favorito');
    await user.click(within(dialog).getByRole('button', { name: 'Criar' }));
    expect(createTag).toHaveBeenCalledWith({
      actorUid: 'user-a',
      name: 'favorito',
    });
  });

  it('announces item removal only after the repository accepts the write', async () => {
    const user = userEvent.setup();
    const deletion = deferred<void>();
    const softDeleteItem = vi.fn<ListItemRepository['softDeleteItem']>(() => deletion.promise);
    renderItems(createListItemRepositoryStub([listItemFixture()], { softDeleteItem }));

    await user.click(await screen.findByRole('button', { name: 'Remover Arroz' }));

    expect(softDeleteItem).toHaveBeenCalledOnce();
    expect(screen.queryByText('Item removido.')).not.toBeInTheDocument();

    deletion.resolve();

    expect(await screen.findByText('Item removido.')).toBeInTheDocument();
  });

  it('never combines a failed removal with success feedback or raw technical details', async () => {
    const user = userEvent.setup();
    const deletion = deferred<void>();
    const softDeleteItem = vi.fn<ListItemRepository['softDeleteItem']>(() => deletion.promise);
    renderItems(createListItemRepositoryStub([listItemFixture()], { softDeleteItem }));

    await user.click(await screen.findByRole('button', { name: 'Remover Arroz' }));
    deletion.reject(
      Object.assign(new Error('Firestore internal path users/user-a/private'), {
        code: 'permission-denied',
      }),
    );

    expect(await screen.findByText('Não foi possível remover o item.')).toBeInTheDocument();
    expect(screen.getByText('Você não tem permissão para realizar esta ação.')).toBeInTheDocument();
    expect(screen.queryByText('Item removido.')).not.toBeInTheDocument();
    expect(screen.queryByText(/Firestore internal path/)).not.toBeInTheDocument();
  });
});
