import type { CatalogItem } from '@/shared/types';
import { normalizeSearchText, tokenizeSearchText } from '@/shared/utils';

import type { CatalogFilters, CatalogUsageSignal, FrequentCatalogItem } from './catalogTypes';

export function catalogItemKey(item: Pick<CatalogItem, 'id' | 'source'>): string {
  return `${item.source}:${item.id}`;
}

function searchableTokens(item: CatalogItem): readonly string[] {
  return tokenizeSearchText(
    [
      item.name,
      ...(item.aliases ?? []),
      ...(item.tags ?? []),
      item.defaultUnit?.name ?? '',
      item.defaultUnit?.abbreviation ?? '',
    ].join(' '),
  );
}

export function catalogItemMatchesQuery(item: CatalogItem, query: string): boolean {
  const queryTokens = tokenizeSearchText(query);
  if (queryTokens.length === 0) return true;

  const itemTokens = searchableTokens(item);
  return queryTokens.every((queryToken) =>
    itemTokens.some((itemToken) => itemToken.startsWith(queryToken)),
  );
}

export function filterCatalogItems(
  items: readonly CatalogItem[],
  filters: CatalogFilters,
): readonly CatalogItem[] {
  return items
    .filter((item) => item.deletedAt == null)
    .filter((item) => item.archived === (filters.archive === 'archived'))
    .filter((item) => filters.categoryId === null || item.categoryId === filters.categoryId)
    .filter((item) => {
      if (filters.tab === 'favorites') return item.source === 'personal' && item.favorite === true;
      if (filters.tab === 'personal') return item.source === 'personal';
      return true;
    })
    .filter((item) => catalogItemMatchesQuery(item, filters.query))
    .sort((left, right) => {
      const nameComparison = left.normalizedName.localeCompare(right.normalizedName, 'pt-BR');
      if (nameComparison !== 0) return nameComparison;
      if (left.source !== right.source) return left.source === 'personal' ? -1 : 1;
      return left.id.localeCompare(right.id);
    });
}

export function getCatalogRepositorySearchTerm(query: string): string {
  return tokenizeSearchText(query)[0] ?? '';
}

interface AggregatedUsage {
  occurrenceCount: number;
  lastUsedAt?: CatalogUsageSignal['lastUsedAt'];
}

function usageKey(signal: CatalogUsageSignal): string | null {
  if (signal.catalogSource == null || signal.catalogItemId == null) return null;
  return `${signal.catalogSource}:${signal.catalogItemId}`;
}

function aggregateUsage(
  target: Map<string, AggregatedUsage>,
  key: string,
  signal: CatalogUsageSignal,
): void {
  const existing = target.get(key);
  const lastUsedAt =
    (signal.lastUsedAt?.toMillis() ?? -1) > (existing?.lastUsedAt?.toMillis() ?? -1)
      ? signal.lastUsedAt
      : existing?.lastUsedAt;
  target.set(key, {
    occurrenceCount: (existing?.occurrenceCount ?? 0) + signal.occurrenceCount,
    lastUsedAt,
  });
}

/**
 * Derives frequent suggestions from list/history usage instead of persisting a
 * mutable `frequent` flag. Exact catalog references win; snapshot names keep
 * older, reference-less list items useful.
 */
export function deriveFrequentCatalogItems(
  items: readonly CatalogItem[],
  signals: readonly CatalogUsageSignal[],
  limit = 5,
): readonly FrequentCatalogItem[] {
  if (!Number.isSafeInteger(limit) || limit < 0) {
    throw new RangeError('O limite de itens frequentes deve ser um inteiro não negativo.');
  }

  const exactUsage = new Map<string, AggregatedUsage>();
  const nameUsage = new Map<string, AggregatedUsage>();

  for (const signal of signals) {
    if (!Number.isSafeInteger(signal.occurrenceCount) || signal.occurrenceCount <= 0) continue;
    const exactKey = usageKey(signal);
    if (exactKey !== null) {
      aggregateUsage(exactUsage, exactKey, signal);
    } else {
      const normalizedName = normalizeSearchText(signal.itemNameSnapshot);
      if (normalizedName.length > 0) aggregateUsage(nameUsage, normalizedName, signal);
    }
  }

  const candidates = items
    .filter((item) => !item.archived && item.deletedAt == null)
    .map((item): FrequentCatalogItem | null => {
      const usage = exactUsage.get(catalogItemKey(item)) ?? nameUsage.get(item.normalizedName);
      if (usage === undefined) return null;
      return {
        item,
        occurrenceCount: usage.occurrenceCount,
        lastUsedAt: usage.lastUsedAt,
      };
    })
    .filter((candidate): candidate is FrequentCatalogItem => candidate !== null)
    .sort((left, right) => {
      const countComparison = right.occurrenceCount - left.occurrenceCount;
      if (countComparison !== 0) return countComparison;
      const dateComparison =
        (right.lastUsedAt?.toMillis() ?? -1) - (left.lastUsedAt?.toMillis() ?? -1);
      if (dateComparison !== 0) return dateComparison;
      if (left.item.source !== right.item.source) {
        return left.item.source === 'personal' ? -1 : 1;
      }
      return left.item.normalizedName.localeCompare(right.item.normalizedName, 'pt-BR');
    });

  const selectedNames = new Set<string>();
  const selected: FrequentCatalogItem[] = [];
  for (const candidate of candidates) {
    if (selectedNames.has(candidate.item.normalizedName)) continue;
    selectedNames.add(candidate.item.normalizedName);
    selected.push(candidate);
    if (selected.length === limit) break;
  }
  return selected;
}
