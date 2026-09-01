import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { UiProvider } from '@/app/providers';

import type { ListRepository } from '../application';
import {
  collectionSnapshot,
  createListRepositoryStub,
  testList,
  testListItem,
  testListSummary,
  testListTemplate,
  testMember,
  testTimestamp,
} from '../testing/listTestUtils';
import { DuplicateListDialog } from './DuplicateListDialog';
import { ListFeatureProvider } from './ListFeatureProvider';
import { ListCategoryManager } from './ListCategoryManager';
import { ListDetailsPage } from './ListDetailsPage';
import { CreateListPage } from './ListForm';
import { ListsPage } from './ListsPage';
import { ListsTrashPage } from './ListsTrashPage';

function renderFeature(node: ReactNode, repository: ListRepository, initialEntry = '/app/lists') {
  return render(
    <UiProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <ListFeatureProvider actorDisplayName="Ana Maria" actorUid="user-a" repository={repository}>
          {node}
        </ListFeatureProvider>
      </MemoryRouter>
    </UiProvider>,
  );
}

describe('list UI flows', () => {
  it('filters the responsive home between owned and shared lists and by search', async () => {
    const user = userEvent.setup();
    const owned = testListSummary({ id: 'owned', name: 'Compras', normalizedName: 'compras' });
    const shared = testListSummary({
      id: 'shared',
      name: 'Presentes da Bel',
      normalizedName: 'presentes da bel',
      ownerUid: 'user-b',
      currentUserRole: 'editor',
    });
    const repository = createListRepositoryStub({
      watchAccessibleLists: vi.fn<ListRepository['watchAccessibleLists']>((_input, observer) => {
        observer.next(collectionSnapshot([owned, shared]));
        return () => undefined;
      }),
    });

    renderFeature(<ListsPage />, repository);

    expect(screen.getByText('Olá, Ana')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Abrir lista Compras' })).toBeInTheDocument();
    expect(screen.getAllByText('Estimado:').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/123,45/u).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Categorias' })).toHaveAttribute(
      'href',
      '/app/settings/list-categories',
    );
    expect(screen.getByRole('link', { name: 'Abrir lista Presentes da Bel' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Compartilhadas' }));
    expect(screen.queryByRole('link', { name: 'Abrir lista Compras' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir lista Presentes da Bel' })).toBeInTheDocument();

    await user.clear(screen.getByRole('textbox', { name: 'Pesquisar listas' }));
    await user.type(screen.getByRole('textbox', { name: 'Pesquisar listas' }), 'inexistente');
    expect(screen.getByText('Nenhuma lista encontrada')).toBeInTheDocument();
  });

  it('blocks list lifecycle controls while a purchase session is active', async () => {
    const activePurchase = testListSummary({ activePurchaseSessionId: 'session-a' });
    const repository = createListRepositoryStub({
      watchList: vi.fn<ListRepository['watchList']>((_listId, observer) => {
        observer.next(activePurchase);
        return () => undefined;
      }),
    });

    renderFeature(
      <Routes>
        <Route path="/app/lists/:listId" element={<ListDetailsPage />} />
      </Routes>,
      repository,
      '/app/lists/list-a',
    );

    expect(await screen.findByText(/Há uma compra em andamento/u)).toBeInTheDocument();
    for (const name of ['Editar', 'Concluir', 'Arquivar', 'Excluir']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
  });

  it('creates a typed list with category snapshot and integer-cent budget', async () => {
    const user = userEvent.setup();
    const createListMock = vi.fn<ListRepository['createList']>((command) =>
      Promise.resolve(testList({ id: 'created-list', name: command.name, type: command.type })),
    );
    const repository = createListRepositoryStub({
      watchListCategories: vi.fn<ListRepository['watchListCategories']>((_actorUid, observer) => {
        observer.next({
          categories: [
            {
              id: 'home-category',
              kind: 'list',
              source: 'personal',
              ownerUid: 'user-a',
              name: 'Apartamento',
              normalizedName: 'apartamento',
              archived: false,
            },
          ],
          fromCache: false,
          hasPendingWrites: false,
        });
        return () => undefined;
      }),
      createList: createListMock,
    });

    renderFeature(
      <Routes>
        <Route path="/app/lists/new" element={<CreateListPage />} />
        <Route path="/app/lists/:listId" element={<div>Lista criada</div>} />
      </Routes>,
      repository,
      '/app/lists/new',
    );

    await user.type(screen.getByRole('textbox', { name: /Nome/ }), 'Eletrodomésticos');
    await user.click(screen.getByRole('button', { name: /Wishlist/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Categoria' }), 'home-category');
    await user.type(screen.getByRole('textbox', { name: 'Orçamento' }), '2.199,90');
    await user.click(screen.getByRole('button', { name: 'Criar lista' }));

    expect(await screen.findByText('Lista criada')).toBeInTheDocument();
    expect(createListMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUid: 'user-a',
        name: 'Eletrodomésticos',
        type: 'wishlist',
        categoryId: 'home-category',
        categoryNameSnapshot: 'Apartamento',
        budgetCents: 219_990,
        sortMode: 'priority',
      }),
    );
  });

  it('uses a template as editable defaults and persists its suggested item configuration', async () => {
    const user = userEvent.setup();
    const template = testListTemplate();
    const createFromTemplateMock = vi.fn<ListRepository['createListFromTemplate']>((command) =>
      Promise.resolve(testList({ id: 'templated-list', name: command.name, type: command.type })),
    );
    const repository = createListRepositoryStub({
      listTemplates: vi.fn(() => Promise.resolve([template])),
      createListFromTemplate: createFromTemplateMock,
    });

    renderFeature(
      <Routes>
        <Route path="/app/lists/new" element={<CreateListPage />} />
        <Route path="/app/lists/:listId" element={<div>Lista de template criada</div>} />
      </Routes>,
      repository,
      '/app/lists/new',
    );

    const templateSelect = screen.getByRole('combobox', { name: 'Template inicial' });
    await screen.findByRole('option', { name: template.name });
    await user.selectOptions(templateSelect, template.id);
    expect(screen.getByRole('textbox', { name: /Nome/ })).toHaveValue(template.name);
    expect(screen.getByText(/1 item sugerido será criado/)).toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: /Nome/ }));
    await user.type(screen.getByRole('textbox', { name: /Nome/ }), 'Compras editadas');
    await user.click(screen.getByRole('button', { name: 'Criar lista' }));

    expect(await screen.findByText('Lista de template criada')).toBeInTheDocument();
    expect(createFromTemplateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUid: 'user-a',
        templateId: template.id,
        name: 'Compras editadas',
        type: template.listType,
      }),
    );
  });

  it('removes a category only after choosing where its list references go', async () => {
    const user = userEvent.setup();
    const removeCategoryMock = vi.fn<ListRepository['removePersonalCategory']>(() =>
      Promise.resolve(),
    );
    const repository = createListRepositoryStub({
      watchListCategories: vi.fn<ListRepository['watchListCategories']>((_actorUid, observer) => {
        observer.next({
          categories: [
            {
              id: 'home',
              kind: 'list',
              source: 'personal',
              ownerUid: 'user-a',
              name: 'Casa',
              normalizedName: 'casa',
              archived: false,
              deletedAt: null,
            },
            {
              id: 'family',
              kind: 'list',
              source: 'personal',
              ownerUid: 'user-a',
              name: 'Família',
              normalizedName: 'familia',
              archived: false,
              deletedAt: null,
            },
            {
              id: 'removed',
              kind: 'list',
              source: 'personal',
              ownerUid: 'user-a',
              name: 'Categoria removida',
              normalizedName: 'categoria removida',
              archived: true,
              deletedAt: testTimestamp(),
            },
          ],
          fromCache: false,
          hasPendingWrites: false,
        });
        return () => undefined;
      }),
      removePersonalCategory: removeCategoryMock,
    });

    renderFeature(<ListCategoryManager />, repository, '/app/settings/list-categories');

    expect(screen.queryByText('Categoria removida')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Remover categoria Casa' }));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/Nenhuma lista ou item será excluído/)).toBeInTheDocument();
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Destino das referências' }),
      'family',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Remover categoria' }));

    await waitFor(() =>
      expect(removeCategoryMock).toHaveBeenCalledWith(
        {
          actorUid: 'user-a',
          categoryId: 'home',
          replacementCategoryId: 'family',
        },
        expect.any(Function),
      ),
    );
  });

  it('duplicates the recurring preselection and keeps the same operation key on retry', async () => {
    const user = userEvent.setup();
    const sourceList = testListSummary({ memberCount: 2 });
    const source = {
      list: sourceList,
      items: [
        testListItem({
          id: 'recurring',
          name: 'Arroz',
          recurring: { type: 'monthly', interval: 1 },
        }),
        testListItem({ id: 'optional', name: 'Azeite' }),
      ],
      members: [testMember(), testMember({ uid: 'user-b', role: 'editor' })],
    };
    const duplicateListMock = vi.fn<ListRepository['duplicateList']>((command) =>
      Promise.resolve(testList({ id: 'duplicated-list', name: command.newName })),
    );
    duplicateListMock.mockRejectedValueOnce(new Error('Falha transitória de rede.'));
    const repository = createListRepositoryStub({
      loadDuplicationSource: vi.fn<ListRepository['loadDuplicationSource']>(() =>
        Promise.resolve(source),
      ),
      duplicateList: duplicateListMock,
    });
    const onCreated = vi.fn();

    renderFeature(
      <DuplicateListDialog list={sourceList} onClose={vi.fn()} onCreated={onCreated} open />,
      repository,
    );

    expect(await screen.findByText('Arroz')).toBeInTheDocument();
    const arroz = screen.getByText('Arroz').closest('label');
    expect(arroz).not.toBeNull();
    expect(within(arroz as HTMLLabelElement).getByRole('checkbox')).toBeChecked();
    expect(
      screen.getByRole('checkbox', { name: /Compartilhar com as mesmas pessoas/ }),
    ).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Criar cópia' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível concluir');
    await user.click(screen.getByRole('button', { name: 'Criar cópia' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith('duplicated-list'));
    expect(duplicateListMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        selectedItemIds: ['recurring'],
        copyMembers: false,
      }),
    );
    expect(duplicateListMock).toHaveBeenCalledTimes(2);
    expect(duplicateListMock.mock.calls[0]?.[0].operationId).toBe(
      duplicateListMock.mock.calls[1]?.[0].operationId,
    );
  });

  it('restores and permanently purges trash entries only after confirmation', async () => {
    const user = userEvent.setup();
    const deleted = testListSummary({
      id: 'deleted-list',
      name: 'Lista removida',
      deletedAt: testTimestamp(Date.now()),
    });
    const restoreListMock = vi.fn<ListRepository['restoreList']>(() => Promise.resolve());
    const purgeListMock = vi.fn<ListRepository['purgeList']>(() => Promise.resolve());
    const repository = createListRepositoryStub({
      watchTrash: vi.fn<ListRepository['watchTrash']>((_actorUid, observer) => {
        observer.next(collectionSnapshot([deleted]));
        return () => undefined;
      }),
      restoreList: restoreListMock,
      purgeList: purgeListMock,
    });

    renderFeature(<ListsTrashPage />, repository, '/app/trash');

    await user.click(await screen.findByRole('button', { name: 'Restaurar' }));
    expect(restoreListMock).toHaveBeenCalledWith({ actorUid: 'user-a', listId: 'deleted-list' });

    await user.click(screen.getByRole('button', { name: 'Excluir permanentemente' }));
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/não pode ser desfeita/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Excluir permanentemente' }));
    await waitFor(() => expect(purgeListMock).toHaveBeenCalled());
  });
});
