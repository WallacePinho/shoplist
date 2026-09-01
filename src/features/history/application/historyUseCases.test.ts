import type { HistoryRepository } from './historyRepository';
import { listPriceHistory, listPurchaseHistory, listPurchaseHistoryItems } from './historyUseCases';

function repositoryStub() {
  const listPurchases = vi.fn<HistoryRepository['listPurchases']>().mockResolvedValue({
    purchases: [],
    nextCursor: null,
    fromCache: false,
    hasPendingWrites: false,
  });
  const listPrices = vi.fn<HistoryRepository['listPrices']>().mockResolvedValue({
    records: [],
    nextCursor: null,
    fromCache: false,
    hasPendingWrites: false,
  });
  const listPurchaseItems = vi.fn<HistoryRepository['listPurchaseItems']>().mockResolvedValue({
    records: [],
    nextCursor: null,
    fromCache: false,
    hasPendingWrites: false,
  });
  const repository: HistoryRepository = {
    listPurchases: (input) => listPurchases(input),
    listPrices: (input) => listPrices(input),
    listPurchaseItems: (input) => listPurchaseItems(input),
  };
  return { repository, listPrices, listPurchaseItems, listPurchases };
}

describe('history use cases', () => {
  it('normalizes an accent-insensitive historical search before persistence access', async () => {
    const { listPrices, repository } = repositoryStub();
    await listPriceHistory(repository, {
      actorUid: 'owner-a',
      pageSize: 20,
      searchTerm: '  Pão   de Açúcar ',
    });
    expect(listPrices).toHaveBeenCalledWith(
      expect.objectContaining({ searchTerm: 'pao de acucar' }),
    );
  });

  it('rejects ambiguous price queries and unsafe page sizes', () => {
    const { listPurchases, repository } = repositoryStub();
    expect(() =>
      listPriceHistory(repository, {
        actorUid: 'owner-a',
        pageSize: 20,
        searchTerm: 'arroz',
        productKey: 'global:rice',
      }),
    ).toThrow('não ambos');
    expect(() => listPurchaseHistory(repository, { actorUid: 'owner-a', pageSize: 500 })).toThrow(
      RangeError,
    );
    expect(listPurchases).not.toHaveBeenCalled();
    expect(() =>
      listPriceHistory(repository, {
        actorUid: 'owner-a',
        pageSize: 20,
        searchTerm: 'a'.repeat(121),
      }),
    ).toThrow('120');
  });

  it('validates detail identifiers before requesting immutable item snapshots', () => {
    const { listPurchaseItems, repository } = repositoryStub();
    expect(() =>
      listPurchaseHistoryItems(repository, {
        actorUid: 'owner-a',
        listId: 'bad/id',
        purchaseSessionId: 'session-a',
        pageSize: 20,
      }),
    ).toThrow();
    expect(listPurchaseItems).not.toHaveBeenCalled();
    expect(() =>
      listPurchaseHistoryItems(repository, {
        actorUid: 'owner-a',
        listId: 'list-a',
        purchaseSessionId: 'session-a',
        pageSize: 20,
        cursor: { itemNameSnapshot: 'Arroz', documentId: 'bad/id' },
      }),
    ).toThrow();
  });
});
