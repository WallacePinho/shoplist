import type { ListItem } from '@/shared/types';
import { calculateTotalPriceCents } from '@/shared/utils';

export type ItemPriceKind = 'estimated' | 'paid';

export interface DisplayItemPrice {
  readonly cents: number;
  readonly kind: ItemPriceKind;
  readonly basis: 'total' | 'unit';
}

export interface PriceFields {
  readonly quantity: number | null;
  readonly estimatedUnitPriceCents: number | null;
  readonly estimatedTotalPriceCents: number | null;
  readonly paidUnitPriceCents: number | null;
  readonly paidTotalPriceCents: number | null;
}

export function calculatedLineTotal(
  unitPriceCents: number | null,
  quantity: number | null,
): number | null {
  if (unitPriceCents === null) return null;
  return calculateTotalPriceCents(unitPriceCents, quantity ?? 1);
}

export function resolvePriceTotal(
  totalPriceCents: number | null,
  unitPriceCents: number | null,
  quantity: number | null,
): number | null {
  return totalPriceCents ?? calculatedLineTotal(unitPriceCents, quantity);
}

export function getDisplayItemPrice(
  item: Pick<ListItem, keyof PriceFields>,
): DisplayItemPrice | null {
  const paidTotal = resolvePriceTotal(
    item.paidTotalPriceCents ?? null,
    item.paidUnitPriceCents ?? null,
    item.quantity ?? null,
  );
  if (paidTotal !== null) return { cents: paidTotal, kind: 'paid', basis: 'total' };
  if (item.paidUnitPriceCents != null) {
    return { cents: item.paidUnitPriceCents, kind: 'paid', basis: 'unit' };
  }

  const estimatedTotal = resolvePriceTotal(
    item.estimatedTotalPriceCents ?? null,
    item.estimatedUnitPriceCents ?? null,
    item.quantity ?? null,
  );
  if (estimatedTotal !== null) {
    return { cents: estimatedTotal, kind: 'estimated', basis: 'total' };
  }
  if (item.estimatedUnitPriceCents != null) {
    return { cents: item.estimatedUnitPriceCents, kind: 'estimated', basis: 'unit' };
  }
  return null;
}

export function sumItemPrices(items: readonly Pick<ListItem, keyof PriceFields | 'deletedAt'>[]): {
  readonly estimatedCents: number;
  readonly paidCents: number;
} {
  let estimatedCents = 0;
  let paidCents = 0;
  for (const item of items) {
    if (item.deletedAt != null) continue;
    paidCents +=
      resolvePriceTotal(
        item.paidTotalPriceCents ?? null,
        item.paidUnitPriceCents ?? null,
        item.quantity ?? null,
      ) ?? 0;
    estimatedCents +=
      resolvePriceTotal(
        item.estimatedTotalPriceCents ?? null,
        item.estimatedUnitPriceCents ?? null,
        item.quantity ?? null,
      ) ?? 0;
  }
  return { estimatedCents, paidCents };
}
