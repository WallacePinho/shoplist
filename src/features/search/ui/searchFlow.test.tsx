import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { UiProvider } from '@/app/providers';

import type { SearchService } from '../application';
import type { GlobalSearchPage } from '../domain';
import { SearchFeatureProvider } from './SearchFeatureProvider';
import { SearchPage } from './SearchPage';

const timestamp = {
  seconds: 1_786_723_200,
  nanoseconds: 0,
  toDate: () => new Date('2026-08-15T12:00:00.000Z'),
  toMillis: () => Date.parse('2026-08-15T12:00:00.000Z'),
};

const nextCatalogCursor = {
  queryKey: 'pao',
  source: 'global',
  normalizedName: 'pao de acucar',
  documentId: 'bread',
} as const;

function firstPage(): GlobalSearchPage {
  return {
    query: 'pao',
    lists: {
      results: [
        {
          type: 'list',
          id: 'list-a',
          name: 'Pães da semana',
          description: 'Compras da padaria',
          categoryNameSnapshot: 'Casa',
          listType: 'shopping',
          status: 'active',
          currentUserRole: 'owner',
          updatedAt: timestamp,
        },
      ],
      nextCursor: null,
      fromCache: false,
      hasPendingWrites: false,
    },
    catalog: {
      results: [
        {
          type: 'catalog_item',
          id: 'bread',
          source: 'global',
          name: 'Pão de Açúcar',
          categoryId: 'food',
          defaultUnitLabel: 'pacote (pct)',
          favorite: false,
        },
      ],
      nextCursor: nextCatalogCursor,
      fromCache: false,
      hasPendingWrites: false,
    },
    history: {
      results: [
        {
          type: 'price_history',
          id: 'session_item',
          listId: 'list-a',
          purchaseSessionId: 'session-a',
          listNameSnapshot: 'Compras Agosto',
          itemNameSnapshot: 'Pão de Açúcar',
          storeNameSnapshot: 'Mercado Central',
          unitPriceCents: 1_299,
          totalPriceCents: 2_598,
          purchasedAt: timestamp,
        },
      ],
      nextCursor: null,
      fromCache: false,
      hasPendingWrites: false,
    },
    fromCache: false,
    hasPendingWrites: false,
  };
}

function renderSearch(service: SearchService) {
  return render(
    <UiProvider>
      <MemoryRouter>
        <SearchFeatureProvider actorUid="user-a" service={service}>
          <SearchPage debounceMilliseconds={0} />
        </SearchFeatureProvider>
      </MemoryRouter>
    </UiProvider>,
  );
}

describe('global search UI', () => {
  it('debounces input and renders authorized results grouped by source', async () => {
    const user = userEvent.setup();
    const search = vi.fn<SearchService['search']>(() => Promise.resolve(firstPage()));
    const service: SearchService = {
      search,
      continueSearch: vi.fn(() => Promise.reject(new Error('not used'))),
    };
    renderSearch(service);

    expect(screen.getByText('O que você procura?')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Pesquisa global' }), 'PÃO');

    expect(await screen.findByRole('link', { name: 'Abrir lista Pães da semana' })).toHaveAttribute(
      'href',
      '/app/lists/list-a',
    );
    expect(screen.getByRole('link', { name: 'Abrir Pão de Açúcar no catálogo' })).toHaveAttribute(
      'href',
      '/app/catalog?query=P%C3%A3o%20de%20A%C3%A7%C3%BAcar',
    );
    expect(screen.getByRole('link', { name: 'Abrir histórico de Pão de Açúcar' })).toHaveAttribute(
      'href',
      '/app/history?query=P%C3%A3o%20de%20A%C3%A7%C3%BAcar',
    );
    expect(search).toHaveBeenCalledWith({
      actorUid: 'user-a',
      query: 'pao',
      pageSize: 8,
    });
  });

  it('loads and appends an independent section cursor without repeating initial sources', async () => {
    const user = userEvent.setup();
    const continueSearch = vi.fn<SearchService['continueSearch']>(() =>
      Promise.resolve({
        section: 'catalog',
        page: {
          results: [
            {
              type: 'catalog_item',
              id: 'bread-personal',
              source: 'personal',
              name: 'Pão artesanal',
              categoryId: null,
              defaultUnitLabel: null,
              favorite: true,
            },
          ],
          nextCursor: null,
          fromCache: true,
          hasPendingWrites: false,
        },
      }),
    );
    const service: SearchService = {
      search: vi.fn(() => Promise.resolve(firstPage())),
      continueSearch,
    };
    renderSearch(service);
    await user.type(screen.getByRole('searchbox', { name: 'Pesquisa global' }), 'pao');
    await screen.findByRole('link', { name: 'Abrir Pão de Açúcar no catálogo' });
    await user.click(screen.getByRole('button', { name: 'Carregar mais em catálogo' }));

    expect(
      await screen.findByRole('link', { name: 'Abrir Pão artesanal no catálogo' }),
    ).toBeVisible();
    expect(continueSearch).toHaveBeenCalledWith({
      actorUid: 'user-a',
      query: 'pao',
      pageSize: 8,
      continuation: { section: 'catalog', cursor: nextCatalogCursor },
    });
    expect(screen.getByText('Resultados em cache')).toBeVisible();
  });

  it('keeps pagination reachable when the first bounded window has no matches', async () => {
    const user = userEvent.setup();
    const cursor = {
      queryKey: 'arroz',
      membershipPosition: {
        joinedAtSeconds: 1_786_723_200,
        joinedAtNanoseconds: 0,
        documentPath: 'lists/list-a/members/user-a',
      },
    } as const;
    const emptyFirstWindow: GlobalSearchPage = {
      query: 'arroz',
      lists: { results: [], nextCursor: cursor, fromCache: false, hasPendingWrites: false },
      catalog: { results: [], nextCursor: null, fromCache: false, hasPendingWrites: false },
      history: { results: [], nextCursor: null, fromCache: false, hasPendingWrites: false },
      fromCache: false,
      hasPendingWrites: false,
    };
    const sourceList = firstPage().lists.results[0];
    if (sourceList === undefined) throw new Error('Resultado-base de lista ausente.');
    const continueSearch = vi.fn<SearchService['continueSearch']>(() =>
      Promise.resolve({
        section: 'lists',
        page: {
          results: [
            {
              ...sourceList,
              id: 'rice-list',
              name: 'Lista de arroz',
            },
          ],
          nextCursor: null,
          fromCache: false,
          hasPendingWrites: false,
        },
      }),
    );
    renderSearch({
      search: vi.fn(() => Promise.resolve(emptyFirstWindow)),
      continueSearch,
    });

    await user.type(screen.getByRole('searchbox', { name: 'Pesquisa global' }), 'arroz');
    await user.click(await screen.findByRole('button', { name: 'Carregar mais em listas' }));

    expect(await screen.findByRole('link', { name: 'Abrir lista Lista de arroz' })).toBeVisible();
    expect(continueSearch).toHaveBeenCalledWith({
      actorUid: 'user-a',
      query: 'arroz',
      pageSize: 8,
      continuation: { section: 'lists', cursor },
    });
  });

  it('shows a recoverable error without exposing technical details', async () => {
    const user = userEvent.setup();
    const search = vi.fn<SearchService['search']>(() =>
      Promise.reject(new Error('FirebaseError: permission-denied')),
    );
    const service: SearchService = {
      search,
      continueSearch: vi.fn(() => Promise.reject(new Error('not used'))),
    };
    renderSearch(service);
    await user.type(screen.getByRole('searchbox', { name: 'Pesquisa global' }), 'arroz');

    expect(await screen.findByText('Não foi possível buscar')).toBeVisible();
    expect(screen.queryByText(/FirebaseError/)).not.toBeInTheDocument();
    const callsBeforeRetry = search.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() => expect(search).toHaveBeenCalledTimes(callsBeforeRetry + 1));
  });
});
