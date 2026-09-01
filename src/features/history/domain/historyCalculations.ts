import type { PriceRecord, PriceStatistics } from '@/shared/types';
import { tokenizeSearchText } from '@/shared/utils';

import type { PriceComparison, PriceProductSummary, ProductPriceHistory } from './historyTypes';

function compareIdentity(left: PriceRecord, right: PriceRecord): number {
  return left.listId.localeCompare(right.listId) || right.id.localeCompare(left.id);
}

export function comparePriceRecordsByNewest(left: PriceRecord, right: PriceRecord): number {
  return right.purchasedAt.toMillis() - left.purchasedAt.toMillis() || compareIdentity(left, right);
}

export function comparableUnitPriceCents(record: PriceRecord): number | null {
  if (!record.priceKnown || record.totalPriceCents === null) return null;
  if (record.unitPriceCents !== null && record.unitPriceCents !== undefined) {
    return record.unitPriceCents;
  }
  if (record.quantity !== null && record.quantity !== undefined && record.quantity > 0) {
    return Math.round(record.totalPriceCents / record.quantity);
  }
  return record.totalPriceCents;
}

export function matchesPriceRecordSearch(record: PriceRecord, searchTerm: string): boolean {
  const queryTokens = tokenizeSearchText(searchTerm);
  if (queryTokens.length === 0) return true;
  return queryTokens.every((queryToken) =>
    record.searchTokens.some((recordToken) => recordToken.startsWith(queryToken)),
  );
}

export function comparePriceRecordToPrevious(
  current: PriceRecord,
  previous: PriceRecord,
): PriceComparison | null {
  if (
    current.productKey !== previous.productKey ||
    (current.unitSnapshot ?? null) !== (previous.unitSnapshot ?? null)
  ) {
    return null;
  }
  const currentPriceCents = comparableUnitPriceCents(current);
  const previousPriceCents = comparableUnitPriceCents(previous);
  if (currentPriceCents === null || previousPriceCents === null) return null;
  const differenceCents = currentPriceCents - previousPriceCents;
  return {
    currentPriceCents,
    previousPriceCents,
    differenceCents,
    percentageDifference:
      previousPriceCents === 0
        ? null
        : Math.round((differenceCents / previousPriceCents) * 1_000) / 10,
  };
}

function uniqueRecords(records: readonly PriceRecord[]): readonly PriceRecord[] {
  const seen = new Set<string>();
  return records.filter((record) => {
    const key = `${record.listId}:${record.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function calculatePriceStatistics(records: readonly PriceRecord[]): PriceStatistics | null {
  const allComparable = uniqueRecords(records)
    .map((record) => ({ record, priceCents: comparableUnitPriceCents(record) }))
    .filter(
      (entry): entry is { record: PriceRecord; priceCents: number } => entry.priceCents !== null,
    )
    .sort((left, right) => comparePriceRecordsByNewest(left.record, right.record));

  const reference = allComparable[0];
  if (reference === undefined) return null;
  const referenceUnit = reference.record.unitSnapshot ?? null;
  const comparable = allComparable.filter(
    ({ record }) => (record.unitSnapshot ?? null) === referenceUnit,
  );

  const latest = comparable[0];
  if (latest === undefined) return null;
  const previous = comparable[1];
  const prices = comparable.map((entry) => entry.priceCents);
  const difference = previous === undefined ? undefined : latest.priceCents - previous.priceCents;
  const percentage =
    previous === undefined || previous.priceCents === 0
      ? undefined
      : Math.round(((difference ?? 0) / previous.priceCents) * 1_000) / 10;

  const sum = prices.reduce((total, price) => total + BigInt(price), 0n);
  const count = BigInt(prices.length);
  const roundedAverage = Number((sum + count / 2n) / count);

  return {
    recordCount: prices.length,
    latestPriceCents: latest.priceCents,
    previousPriceCents: previous?.priceCents,
    lowestPriceCents: Math.min(...prices),
    highestPriceCents: Math.max(...prices),
    averagePriceCents: roundedAverage,
    differenceFromPreviousCents: difference,
    percentageDifferenceFromPrevious: percentage,
  };
}

export function groupPriceRecordsByProduct(
  records: readonly PriceRecord[],
): readonly PriceProductSummary[] {
  const groups = new Map<string, PriceRecord[]>();
  for (const record of uniqueRecords(records)) {
    const current = groups.get(record.productKey);
    if (current === undefined) groups.set(record.productKey, [record]);
    else current.push(record);
  }

  return [...groups.entries()]
    .map(([productKey, group]) => {
      const sorted = group.sort(comparePriceRecordsByNewest);
      const latest = sorted[0];
      if (latest === undefined) return null;
      const latestKnown = sorted.find((record) => comparableUnitPriceCents(record) !== null);
      return {
        productKey,
        itemNameSnapshot: latest.itemNameSnapshot,
        latestPurchasedAt: (latestKnown ?? latest).purchasedAt,
        latestStoreNameSnapshot: (latestKnown ?? latest).storeNameSnapshot ?? null,
        latestKnownPriceCents:
          latestKnown === undefined ? null : comparableUnitPriceCents(latestKnown),
        loadedRecordCount: sorted.length,
      } satisfies PriceProductSummary;
    })
    .filter((summary): summary is PriceProductSummary => summary !== null)
    .sort(
      (left, right) =>
        right.latestPurchasedAt.toMillis() - left.latestPurchasedAt.toMillis() ||
        left.itemNameSnapshot.localeCompare(right.itemNameSnapshot, 'pt-BR'),
    );
}

export function buildProductPriceHistory(
  productKey: string,
  records: readonly PriceRecord[],
): ProductPriceHistory {
  const matching = uniqueRecords(records)
    .filter((record) => record.productKey === productKey)
    .sort(comparePriceRecordsByNewest);
  return {
    productKey,
    records: matching,
    statistics: calculatePriceStatistics(matching),
  };
}
