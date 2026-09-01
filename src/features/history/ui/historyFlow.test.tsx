import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { UiProvider } from '@/app/providers';

import type { HistoryPageCursor } from '../domain';
import {
  createHistoryRepositoryStub,
  historyTestPrice,
  historyTestPurchase,
  historyTestTimestamp,
} from '../testing/historyTestUtils';
import { HistoryFeatureProvider } from './HistoryFeatureProvider';
import { HistoryPage } from './HistoryPage';

const nextCursor: HistoryPageCursor = {
  queryKey: 'purchases',
  accessibleListIds: ['list-a'],
  positionsByListId: {
    'list-a': { seconds: 1, nanoseconds: 0, documentId: 'session-a' },
  },
};

function renderHistory(repository = createHistoryRepositoryStub(), initialEntry = '/app/history') {
  return render(
    <UiProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <HistoryFeatureProvider actorUid="owner-a" repository={repository}>
          <HistoryPage />
        </HistoryFeatureProvider>
      </MemoryRouter>
    </UiProvider>,
  );
}

describe('history UI flows', () => {
  it('paginates purchases and opens immutable item details', async () => {
    const user = userEvent.setup();
    const august = historyTestPurchase();
    const july = historyTestPurchase({
      id: 'session-b',
      purchaseSessionId: 'session-b',
      listNameSnapshot: 'Compras Julho',
      purchasedAt: historyTestTimestamp(1_773_835_200_000),
      paidTotalCents: 2_990,
    });
    const listPurchases = vi
      .fn()
      .mockImplementation((input: { readonly cursor?: HistoryPageCursor | null }) =>
        Promise.resolve(
          input.cursor
            ? {
                purchases: [july],
                nextCursor: null,
                fromCache: false,
                hasPendingWrites: false,
              }
            : {
                purchases: [august],
                nextCursor,
                fromCache: false,
                hasPendingWrites: false,
              },
        ),
      );
    const repository = createHistoryRepositoryStub({
      listPurchases,
      listPurchaseItems: () =>
        Promise.resolve({
          records: [historyTestPrice()],
          nextCursor: null,
          fromCache: false,
          hasPendingWrites: false,
        }),
    });
    renderHistory(repository);

    await user.click(await screen.findByRole('button', { name: /Compras Agosto/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getAllByText(/Mercado preservado/).length).toBeGreaterThan(0);
    expect(within(dialog).getByText('Arroz Integral')).toBeInTheDocument();
    expect(within(dialog).getAllByText('R$ 31,90').length).toBeGreaterThan(0);
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }));

    await user.click(screen.getByRole('button', { name: 'Carregar compras anteriores' }));
    expect(await screen.findByRole('button', { name: /Compras Julho/ })).toBeInTheDocument();
    expect(listPurchases).toHaveBeenCalledTimes(2);
  });

  it('opens price search from a deep link and keeps snapshot results authorized by the repository', async () => {
    const listPrices = vi.fn().mockResolvedValue({
      records: [historyTestPrice()],
      nextCursor: null,
      fromCache: false,
      hasPendingWrites: false,
    });
    renderHistory(createHistoryRepositoryStub({ listPrices }), '/app/history?query=arroz%20integr');

    expect(
      await screen.findByRole('textbox', { name: 'Pesquisar no histórico de preços' }),
    ).toHaveValue('arroz integr');
    expect(await screen.findByRole('button', { name: /Arroz Integral/ })).toBeInTheDocument();
    await waitFor(() =>
      expect(listPrices).toHaveBeenCalledWith(
        expect.objectContaining({ actorUid: 'owner-a', searchTerm: 'arroz integr' }),
      ),
    );
  });

  it('shows tested statistics and a comparison timeline for one product', async () => {
    const user = userEvent.setup();
    const latest = historyTestPrice({ id: 'latest', unitPriceCents: 3_190 });
    const previous = historyTestPrice({
      id: 'previous',
      unitPriceCents: 2_990,
      totalPriceCents: 2_990,
      purchasedAt: historyTestTimestamp(1_773_835_200_000),
    });
    const repository = createHistoryRepositoryStub({
      listPrices: (input) =>
        Promise.resolve({
          records: input.productKey ? [latest, previous] : [latest],
          nextCursor: null,
          fromCache: false,
          hasPendingWrites: false,
        }),
    });
    renderHistory(repository);
    await user.click(screen.getByRole('button', { name: 'Preços' }));
    await user.click(await screen.findByRole('button', { name: /Arroz Integral/ }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Último preço')).toBeInTheDocument();
    expect(within(dialog).getByText('Menor preço')).toBeInTheDocument();
    expect(within(dialog).getAllByText('R$ 29,90').length).toBeGreaterThan(0);
    expect(within(dialog).getByText(/em relação à compra anterior/)).toBeInTheDocument();
    expect(within(dialog).getByText('Estatísticas do histórico completo')).toBeInTheDocument();
  });

  it('renders cache and empty states without exposing technical errors', async () => {
    renderHistory(
      createHistoryRepositoryStub({
        listPurchases: () =>
          Promise.resolve({
            purchases: [],
            nextCursor: null,
            fromCache: true,
            hasPendingWrites: false,
          }),
      }),
    );
    expect(await screen.findByText('Dados em cache')).toBeInTheDocument();
    expect(screen.getByText('Nenhuma compra finalizada')).toBeInTheDocument();
  });
});
