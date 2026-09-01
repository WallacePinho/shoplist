import type {
  DomainTimestamp,
  PriceRecord,
  PurchaseHistoryRecord,
  PriceStatistics,
} from '@/shared/types';

export const HISTORY_TABS = ['purchases', 'prices'] as const;

export type HistoryTab = (typeof HISTORY_TABS)[number];

/** A Firestore-independent position inside one list subcollection. */
export interface HistoryCursorPosition {
  readonly seconds: number;
  readonly nanoseconds: number;
  readonly documentId: string;
}

/**
 * Cross-list history is merged client-side after membership-authorized reads.
 * Each list advances independently so an item fetched but not emitted is never
 * skipped on the following page.
 */
export interface HistoryPageCursor {
  readonly queryKey: string;
  readonly accessibleListIds: readonly string[];
  readonly positionsByListId: Readonly<Record<string, HistoryCursorPosition>>;
}

export interface HistoryPageMetadata {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface PurchaseHistoryPage extends HistoryPageMetadata {
  readonly purchases: readonly PurchaseHistoryRecord[];
  readonly nextCursor: HistoryPageCursor | null;
}

export interface PriceHistoryPage extends HistoryPageMetadata {
  readonly records: readonly PriceRecord[];
  readonly nextCursor: HistoryPageCursor | null;
}

export interface PurchaseItemCursor {
  readonly itemNameSnapshot: string;
  readonly documentId: string;
}

export interface PurchaseItemsPage extends HistoryPageMetadata {
  readonly records: readonly PriceRecord[];
  readonly nextCursor: PurchaseItemCursor | null;
}

export interface PriceProductSummary {
  readonly productKey: string;
  readonly itemNameSnapshot: string;
  readonly latestPurchasedAt: DomainTimestamp;
  readonly latestStoreNameSnapshot: string | null;
  readonly latestKnownPriceCents: number | null;
  readonly loadedRecordCount: number;
}

export interface ProductPriceHistory {
  readonly productKey: string;
  readonly records: readonly PriceRecord[];
  readonly statistics: PriceStatistics | null;
}

export interface PriceComparison {
  readonly currentPriceCents: number;
  readonly previousPriceCents: number;
  readonly differenceCents: number;
  readonly percentageDifference: number | null;
}
