import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { UiProvider } from '@/app/providers';

import type { PersonalCatalogRepository } from '../application';
import {
  catalogTestCategory,
  catalogTestItem,
  catalogTestTimestamp,
  createCatalogUsageRepositoryStub,
  createGlobalCatalogReaderStub,
  createPersonalCatalogRepositoryStub,
} from '../testing/catalogTestUtils';
import { CatalogFeatureProvider } from './CatalogFeatureProvider';
import { CatalogPage } from './CatalogPage';
import { catalogToaster } from './catalogToaster';

const globalRice = catalogTestItem({
  id: 'global-rice',
  source: 'global',
  name: 'Arroz',
  normalizedName: 'arroz',
  aliases: ['arroz branco'],
});

const personalCoffee = catalogTestItem({
  id: 'personal-coffee',
  name: 'Café Pilão 500g',
  normalizedName: 'cafe pilao 500g',
  categoryId: 'alimentos',
  aliases: ['café torrado'],
  tags: ['café da manhã'],
  favorite: true,
});

class PointerEventStub extends MouseEvent {}

beforeAll(() => {
  Object.defineProperty(window, 'PointerEvent', {
    configurable: true,
    value: PointerEventStub,
  });
});

function renderCatalog(personalRepository: PersonalCatalogRepository, route = '/app/catalog') {
  const globalRepository = createGlobalCatalogReaderStub([globalRice], [catalogTestCategory()]);
  const usageRepository = createCatalogUsageRepositoryStub([
    {
      catalogSource: 'global',
      catalogItemId: 'global-rice',
      itemNameSnapshot: 'Arroz',
      occurrenceCount: 4,
      lastUsedAt: catalogTestTimestamp(4_000),
    },
  ]);

  return render(
    <UiProvider>
      <MemoryRouter initialEntries={[route]}>
        <CatalogFeatureProvider
          actorUid="user-a"
          globalRepository={globalRepository}
          personalRepository={personalRepository}
          usageRepository={usageRepository}
        >
          <CatalogPage />
        </CatalogFeatureProvider>
      </MemoryRouter>
    </UiProvider>,
  );
}

function repositoryWithItems(
  items: readonly ReturnType<typeof catalogTestItem>[] = [personalCoffee],
  overrides: Partial<PersonalCatalogRepository> = {},
): PersonalCatalogRepository {
  return createPersonalCatalogRepositoryStub({
    watchItems: (_input, observer) => {
      observer.next({ items, hasMore: false, fromCache: false, hasPendingWrites: false });
      return () => undefined;
    },
    watchReferenceData: (_actorUid, observer) => {
      observer.next({
        data: {
          personalCategories: [],
          personalUnits: [],
          personalTags: [
            {
              id: 'breakfast',
              ownerUid: 'user-a',
              name: 'café da manhã',
              normalizedName: 'cafe da manha',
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
    ...overrides,
  });
}

afterEach(() => {
  act(() => catalogToaster.remove());
});

describe('catalog UI flows', () => {
  it('applies a global-search query received through the catalog route', async () => {
    renderCatalog(repositoryWithItems(), '/app/catalog?query=caf%C3%A9%20torrado');

    expect(await screen.findByRole('textbox', { name: 'Pesquisar catálogo' })).toHaveValue(
      'café torrado',
    );
    expect(screen.getByRole('heading', { name: 'Café Pilão 500g' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Arroz' })).not.toBeInTheDocument();
  });

  it('searches aliases and switches between all and favorite personal items', async () => {
    const user = userEvent.setup();
    renderCatalog(repositoryWithItems());

    expect(await screen.findByRole('heading', { name: 'Arroz' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Café Pilão 500g' })).toBeInTheDocument();
    expect(screen.getByText('Usados frequentemente')).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Pesquisar catálogo' }), 'torr');
    expect(screen.queryByRole('heading', { name: 'Arroz' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Café Pilão 500g' })).toBeInTheDocument();

    await user.clear(screen.getByRole('textbox', { name: 'Pesquisar catálogo' }));
    await user.click(screen.getByRole('button', { name: 'Favoritos' }));
    expect(screen.queryByRole('heading', { name: 'Arroz' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Café Pilão 500g' })).toBeInTheDocument();
  });

  it('creates an independent personal copy based on a global item', async () => {
    const user = userEvent.setup();
    const createItem = vi.fn<PersonalCatalogRepository['createItem']>((command) =>
      Promise.resolve(
        catalogTestItem({
          id: 'personal-rice',
          name: command.name,
          normalizedName: command.normalizedName,
          basedOnGlobalItemId: command.basedOnGlobalItemId,
        }),
      ),
    );
    renderCatalog(repositoryWithItems([], { createItem }));

    await user.click(
      await screen.findByRole('button', { name: 'Criar item pessoal baseado em Arroz' }),
    );
    const name = screen.getByRole('textbox', { name: /Nome/ });
    await user.clear(name);
    await user.type(name, 'Arroz Tio João 5kg');
    await user.clear(screen.getByRole('textbox', { name: 'Aliases de busca' }));
    await user.type(screen.getByRole('textbox', { name: 'Aliases de busca' }), 'arroz premium');
    await user.click(screen.getByRole('checkbox', { name: 'Adicionar aos favoritos' }));
    await user.click(screen.getByRole('button', { name: 'Criar no meu catálogo' }));

    await waitFor(() =>
      expect(createItem).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUid: 'user-a',
          name: 'Arroz Tio João 5kg',
          normalizedName: 'arroz tio joao 5kg',
          basedOnGlobalItemId: 'global-rice',
          aliases: ['arroz premium'],
          favorite: true,
        }),
      ),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('creates an item from scratch with a custom unit and tags', async () => {
    const user = userEvent.setup();
    const createItem = vi.fn<PersonalCatalogRepository['createItem']>((command) =>
      Promise.resolve(catalogTestItem({ id: 'created', name: command.name })),
    );
    renderCatalog(repositoryWithItems([], { createItem }));

    await user.click(await screen.findByRole('button', { name: 'Criar item' }));
    await user.type(screen.getByRole('textbox', { name: /Nome/ }), 'Ração para gato');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Unidade padrão' }), 'custom');
    await user.type(screen.getByRole('textbox', { name: 'Nome da unidade' }), 'fardo');
    await user.type(screen.getByRole('textbox', { name: 'Abreviação' }), 'fd');
    await user.type(screen.getByRole('combobox', { name: 'Tags' }), 'pet, mensal');
    await user.click(screen.getByRole('button', { name: 'Criar item' }));

    await waitFor(() =>
      expect(createItem).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Ração para gato',
          defaultUnit: { name: 'fardo', abbreviation: 'fd' },
          tags: ['pet', 'mensal'],
          basedOnGlobalItemId: null,
        }),
      ),
    );
  });

  it('edits, favorites, archives and soft-deletes only personal items with undo', async () => {
    const user = userEvent.setup();
    const updateItem = vi.fn<PersonalCatalogRepository['updateItem']>(() => Promise.resolve());
    const setFavorite = vi.fn<PersonalCatalogRepository['setFavorite']>(() => Promise.resolve());
    const setArchived = vi.fn<PersonalCatalogRepository['setArchived']>(() => Promise.resolve());
    const softDeleteItem = vi.fn<PersonalCatalogRepository['softDeleteItem']>(() =>
      Promise.resolve(),
    );
    const restoreDeletedItem = vi.fn<PersonalCatalogRepository['restoreDeletedItem']>(() =>
      Promise.resolve(),
    );
    renderCatalog(
      repositoryWithItems([personalCoffee], {
        updateItem,
        setFavorite,
        setArchived,
        softDeleteItem,
        restoreDeletedItem,
      }),
    );

    await user.click(await screen.findByRole('button', { name: 'Editar Café Pilão 500g' }));
    const name = screen.getByRole('textbox', { name: /Nome/ });
    await user.clear(name);
    await user.type(name, 'Café Pilão 250g');
    await user.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() =>
      expect(updateItem).toHaveBeenCalledWith(
        expect.objectContaining({ itemId: 'personal-coffee', name: 'Café Pilão 250g' }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Remover Café Pilão 500g dos favoritos' }));
    await waitFor(() =>
      expect(setFavorite).toHaveBeenCalledWith({
        actorUid: 'user-a',
        itemId: 'personal-coffee',
        favorite: false,
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Arquivar Café Pilão 500g' }));
    await waitFor(() =>
      expect(setArchived).toHaveBeenCalledWith({
        actorUid: 'user-a',
        itemId: 'personal-coffee',
        archived: true,
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Remover Café Pilão 500g' }));
    await waitFor(() =>
      expect(softDeleteItem).toHaveBeenCalledWith({
        actorUid: 'user-a',
        itemId: 'personal-coffee',
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Desfazer' }));
    await waitFor(() =>
      expect(restoreDeletedItem).toHaveBeenCalledWith({
        actorUid: 'user-a',
        itemId: 'personal-coffee',
      }),
    );
  });
});
