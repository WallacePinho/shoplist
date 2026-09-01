import type { DomainTimestamp, ListItem, PurchaseSessionItemRecord } from '@/shared/types';
import { addCurrencyAmounts, calculateTotalPriceCents } from '@/shared/utils';

import type { PurchaseBudgetSummary, ShoppingItemView } from './shoppingTypes';

function safeQuantity(value: number | null | undefined): number {
  return value != null && Number.isFinite(value) && value > 0 ? value : 1;
}

function computedTotal(
  totalPriceCents: number | null | undefined,
  unitPriceCents: number | null | undefined,
  quantity: number,
): number | null {
  if (totalPriceCents != null) return totalPriceCents;
  if (unitPriceCents == null) return null;
  return calculateTotalPriceCents(unitPriceCents, quantity);
}

export function mergeShoppingItem(
  item: ListItem,
  record: PurchaseSessionItemRecord | null,
): ShoppingItemView {
  const quantity = safeQuantity(record?.quantity ?? item.quantity);
  const unitPrice = record?.paidUnitPriceCents ?? item.paidUnitPriceCents ?? null;
  const totalPrice = computedTotal(
    record?.paidTotalPriceCents ?? item.paidTotalPriceCents,
    unitPrice,
    quantity,
  );
  return {
    item,
    record,
    purchased: record?.purchased ?? item.completed,
    quantity,
    paidUnitPriceCents: unitPrice,
    paidTotalPriceCents: totalPrice,
  };
}

export function mergeShoppingItems(
  items: readonly ListItem[],
  records: readonly PurchaseSessionItemRecord[],
  sessionStartedAt: DomainTimestamp | null = null,
): readonly ShoppingItemView[] {
  const recordsByItemId = new Map(records.map((record) => [record.listItemId, record]));
  return items
    .filter((item) => item.deletedAt == null)
    .filter((item) => {
      if (sessionStartedAt === null || recordsByItemId.has(item.id) || !item.completed) return true;
      // A completed item from an earlier session stays visible in the planning
      // list, but must never be purchased and historized again automatically.
      return (
        item.completedAt !== null &&
        item.completedAt !== undefined &&
        item.completedAt.toMillis() >= sessionStartedAt.toMillis()
      );
    })
    .map((item) => mergeShoppingItem(item, recordsByItemId.get(item.id) ?? null));
}

function estimatedTotal(item: ShoppingItemView): number {
  return (
    computedTotal(
      item.item.estimatedTotalPriceCents,
      item.item.estimatedUnitPriceCents,
      item.quantity,
    ) ?? 0
  );
}

export function calculatePurchaseBudgetSummary(
  items: readonly ShoppingItemView[],
  budgetCents: number | null | undefined,
): PurchaseBudgetSummary {
  const purchased = items.filter((item) => item.purchased);
  const pending = items.filter((item) => !item.purchased);
  const estimatedTotalCents = addCurrencyAmounts(items.map(estimatedTotal));
  const purchasedEstimatedTotalCents = addCurrencyAmounts(purchased.map(estimatedTotal));
  const paidTotalCents = addCurrencyAmounts(purchased.map((item) => item.paidTotalPriceCents ?? 0));
  const remainingEstimatedCents = addCurrencyAmounts(pending.map(estimatedTotal));
  const projectedTotalCents = addCurrencyAmounts([paidTotalCents, remainingEstimatedCents]);
  const parsedBudget = budgetCents ?? null;
  const budgetProgressPercent =
    parsedBudget === null
      ? null
      : parsedBudget === 0
        ? projectedTotalCents === 0
          ? 0
          : 100
        : Math.min(100, (projectedTotalCents / parsedBudget) * 100);

  return {
    itemCount: items.length,
    purchasedItemCount: purchased.length,
    pendingItemCount: pending.length,
    estimatedTotalCents,
    purchasedEstimatedTotalCents,
    paidTotalCents,
    remainingEstimatedCents,
    projectedTotalCents,
    differenceCents: paidTotalCents - purchasedEstimatedTotalCents,
    budgetCents: parsedBudget,
    budgetUsedCents: projectedTotalCents,
    budgetRemainingCents: parsedBudget === null ? null : parsedBudget - projectedTotalCents,
    budgetProgressPercent,
  };
}

export interface SessionItemPriceInput {
  readonly quantity: number;
  readonly unitPriceCents: number | null;
  readonly totalPriceCents: number | null;
}

/**
 * Keeps unit and total prices predictable. The field explicitly edited by the
 * user wins; the companion value is calculated in integer cents.
 */
export function resolveSessionItemPrices(
  input: SessionItemPriceInput,
  editedField: 'unit' | 'total',
): Pick<ShoppingItemView, 'paidUnitPriceCents' | 'paidTotalPriceCents'> {
  if (!Number.isFinite(input.quantity) || input.quantity <= 0) {
    throw new RangeError('A quantidade deve ser maior que zero.');
  }
  if (editedField === 'unit') {
    return {
      paidUnitPriceCents: input.unitPriceCents,
      paidTotalPriceCents:
        input.unitPriceCents === null
          ? null
          : calculateTotalPriceCents(input.unitPriceCents, input.quantity),
    };
  }
  if (input.totalPriceCents === null) {
    return { paidUnitPriceCents: null, paidTotalPriceCents: null };
  }
  const unitPriceCents = Math.round(input.totalPriceCents / input.quantity);
  if (!Number.isSafeInteger(unitPriceCents)) {
    throw new RangeError('O preço unitário calculado excede o limite aceito.');
  }
  return { paidUnitPriceCents: unitPriceCents, paidTotalPriceCents: input.totalPriceCents };
}

export function resolveStoreSnapshot(input: {
  readonly sessionStoreId: string | null | undefined;
  readonly sessionStoreName: string | null | undefined;
  readonly overrideStoreId: string | null | undefined;
  readonly overrideStoreName: string | null | undefined;
}): { readonly storeId: string | null; readonly storeNameSnapshot: string | null } {
  if (input.overrideStoreId != null || input.overrideStoreName != null) {
    return {
      storeId: input.overrideStoreId ?? null,
      storeNameSnapshot: input.overrideStoreName ?? null,
    };
  }
  return {
    storeId: input.sessionStoreId ?? null,
    storeNameSnapshot: input.sessionStoreName ?? null,
  };
}
