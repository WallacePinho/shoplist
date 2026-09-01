import type {
  AppList,
  ListItem,
  ListRole,
  PurchaseSession,
  PurchaseSessionItemRecord,
} from '@/shared/types';

export interface ShoppingListHost extends Pick<
  AppList,
  'id' | 'name' | 'type' | 'status' | 'budgetCents' | 'activePurchaseSessionId'
> {
  readonly currentUserRole: ListRole;
}

export interface ShoppingCollectionMetadata {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface ShoppingItemsSnapshot extends ShoppingCollectionMetadata {
  readonly items: readonly ListItem[];
}

export interface PurchaseSessionRecordsSnapshot extends ShoppingCollectionMetadata {
  readonly records: readonly PurchaseSessionItemRecord[];
}

export interface ActivePurchaseSessionSnapshot extends ShoppingCollectionMetadata {
  readonly session: PurchaseSession | null;
}

export interface ShoppingItemView {
  readonly item: ListItem;
  readonly record: PurchaseSessionItemRecord | null;
  readonly purchased: boolean;
  readonly quantity: number;
  readonly paidUnitPriceCents: number | null;
  readonly paidTotalPriceCents: number | null;
}

export interface PurchaseBudgetSummary {
  readonly itemCount: number;
  readonly purchasedItemCount: number;
  readonly pendingItemCount: number;
  readonly estimatedTotalCents: number;
  readonly purchasedEstimatedTotalCents: number;
  readonly paidTotalCents: number;
  readonly remainingEstimatedCents: number;
  readonly projectedTotalCents: number;
  readonly differenceCents: number;
  readonly budgetCents: number | null;
  readonly budgetUsedCents: number;
  readonly budgetRemainingCents: number | null;
  readonly budgetProgressPercent: number | null;
}
