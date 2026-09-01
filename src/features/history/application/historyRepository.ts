import type {
  HistoryPageCursor,
  PriceHistoryPage,
  PurchaseHistoryPage,
  PurchaseItemCursor,
  PurchaseItemsPage,
} from '../domain';

export interface ListPurchaseHistoryInput {
  readonly actorUid: string;
  readonly pageSize: number;
  readonly cursor?: HistoryPageCursor | null;
}

export interface ListPriceHistoryInput {
  readonly actorUid: string;
  readonly pageSize: number;
  readonly cursor?: HistoryPageCursor | null;
  readonly searchTerm?: string;
  readonly productKey?: string;
}

export interface ListPurchaseItemsInput {
  readonly actorUid: string;
  readonly listId: string;
  readonly purchaseSessionId: string;
  readonly pageSize: number;
  readonly cursor?: PurchaseItemCursor | null;
}

/**
 * Read-only history boundary. Implementations must discover authorization from
 * list memberships and must not attach realtime listeners to old records.
 */
export interface HistoryRepository {
  listPurchases(input: ListPurchaseHistoryInput): Promise<PurchaseHistoryPage>;
  listPrices(input: ListPriceHistoryInput): Promise<PriceHistoryPage>;
  listPurchaseItems(input: ListPurchaseItemsInput): Promise<PurchaseItemsPage>;
}
