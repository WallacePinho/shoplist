import type { CatalogSource, DomainTimestamp } from './common';
import type { UnitReference } from './list';

export const PURCHASE_SESSION_STATUSES = ['active', 'completed', 'cancelled'] as const;

export type PurchaseSessionStatus = (typeof PURCHASE_SESSION_STATUSES)[number];

export const PURCHASE_FINALIZATION_STATES = ['none', 'freezing', 'materializing', 'ready'] as const;

export type PurchaseFinalizationState = (typeof PURCHASE_FINALIZATION_STATES)[number];

export type PendingItemsResolution = 'keep_in_list' | 'complete_list' | 'create_new_list';

export interface PurchaseSession {
  id: string;
  listId: string;
  listNameSnapshot: string;
  status: PurchaseSessionStatus;
  defaultStoreId?: string | null;
  defaultStoreNameSnapshot?: string | null;
  startedBy: string;
  startedAt: DomainTimestamp;
  completedBy?: string | null;
  completedByNameSnapshot?: string | null;
  completedAt?: DomainTimestamp | null;
  cancelledBy?: string | null;
  cancelledAt?: DomainTimestamp | null;
  estimatedTotalCents?: number | null;
  paidTotalCents?: number | null;
  purchasedItemCount: number;
  pendingItemCount: number;
  finalizationState: PurchaseFinalizationState;
  finalizationCommitId?: string | null;
  finalizationStartedAt?: DomainTimestamp | null;
  pendingItemsResolution?: PendingItemsResolution | null;
  pendingListId?: string | null;
  pendingListNameSnapshot?: string | null;
  materializedItemCount: number;
  createdAt: DomainTimestamp;
  updatedAt: DomainTimestamp;
}

/**
 * Mutable, session-scoped purchase state. It is deliberately independent from
 * the list item so concurrent participants update a small document and final
 * history can be materialized from a frozen snapshot.
 */
export interface PurchaseSessionItemRecord {
  id: string;
  listId: string;
  purchaseSessionId: string;
  listItemId: string;
  productKey: string;
  catalogSource?: CatalogSource | null;
  catalogItemId?: string | null;
  itemNameSnapshot: string;
  categoryNameSnapshot?: string | null;
  quantity?: number | null;
  unit?: UnitReference | null;
  purchased: boolean;
  paidUnitPriceCents?: number | null;
  paidTotalPriceCents?: number | null;
  storeOverrideId?: string | null;
  storeOverrideNameSnapshot?: string | null;
  updatedBy: string;
  createdAt: DomainTimestamp;
  updatedAt: DomainTimestamp;
}

export interface PurchasedItemSnapshot {
  id: string;
  listId: string;
  purchaseSessionId: string;
  listItemId: string;
  catalogSource?: CatalogSource | null;
  catalogItemId?: string | null;
  itemNameSnapshot: string;
  categoryNameSnapshot?: string | null;
  quantity?: number | null;
  unit?: UnitReference | null;
  unitPriceCents?: number | null;
  totalPriceCents: number;
  storeId?: string | null;
  storeNameSnapshot?: string | null;
  purchasedBy?: string | null;
  purchasedAt: DomainTimestamp;
}

export interface PurchaseHistoryRecord {
  id: string;
  listId: string;
  listNameSnapshot: string;
  purchaseSessionId: string;
  defaultStoreId?: string | null;
  defaultStoreNameSnapshot?: string | null;
  purchasedAt: DomainTimestamp;
  completedBy: string;
  completedByNameSnapshot?: string | null;
  estimatedTotalCents?: number | null;
  paidTotalCents: number;
  purchasedItemCount: number;
  pendingItemCount: number;
}

export interface PriceRecord {
  id: string;
  listId: string;
  listNameSnapshot: string;
  listItemId: string;
  purchaseSessionId: string;
  finalizationCommitId: string;
  productKey: string;
  catalogSource?: CatalogSource | null;
  catalogItemId?: string | null;
  itemNameSnapshot: string;
  normalizedItemName: string;
  searchTokens: string[];
  searchPrefixes: string[];
  categoryNameSnapshot?: string | null;
  storeId?: string | null;
  storeNameSnapshot?: string | null;
  quantity?: number | null;
  unitSnapshot?: string | null;
  unitPriceCents?: number | null;
  priceKnown: boolean;
  /** `null` means unknown; zero is a known and valid price. */
  totalPriceCents: number | null;
  purchasedAt: DomainTimestamp;
  recordedBy: string;
}

export interface PriceStatistics {
  recordCount: number;
  latestPriceCents: number;
  previousPriceCents?: number;
  lowestPriceCents: number;
  highestPriceCents: number;
  averagePriceCents: number;
  differenceFromPreviousCents?: number;
  percentageDifferenceFromPrevious?: number;
}
