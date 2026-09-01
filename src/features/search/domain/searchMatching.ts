import type { AppList, CatalogItem, PriceRecord } from '@/shared/types';
import { normalizeSearchText, tokenizeSearchText } from '@/shared/utils';

import type { CatalogSearchResult, HistorySearchResult, ListSearchResult } from './searchTypes';

function uniqueNormalizedTokens(values: readonly string[]): readonly string[] {
  return [...new Set(values.flatMap(tokenizeSearchText))];
}

/**
 * Search is deliberately prefix based. Every query token must match at least
 * one candidate token; this makes multi-word refinement deterministic after a
 * single selective Firestore `array-contains` query.
 */
export function matchesSearchTokenPrefixes(
  queryTokens: readonly string[],
  candidateTokens: readonly string[],
): boolean {
  if (queryTokens.length === 0) return false;
  return queryTokens.every((queryToken) =>
    candidateTokens.some((candidateToken) => candidateToken.startsWith(queryToken)),
  );
}

export function listCandidateTokens(list: AppList): readonly string[] {
  return uniqueNormalizedTokens([
    list.name,
    list.description ?? '',
    list.categoryNameSnapshot ?? '',
    ...(list.searchTokens ?? []),
  ]);
}

export function catalogCandidateTokens(item: CatalogItem): readonly string[] {
  return uniqueNormalizedTokens([
    item.name,
    ...(item.aliases ?? []),
    ...(item.tags ?? []),
    item.defaultUnit?.name ?? '',
    item.defaultUnit?.abbreviation ?? '',
    ...(item.searchTokens ?? []),
  ]);
}

export function historyCandidateTokens(record: PriceRecord): readonly string[] {
  return uniqueNormalizedTokens([
    record.itemNameSnapshot,
    record.storeNameSnapshot ?? '',
    record.listNameSnapshot,
    ...record.searchTokens,
  ]);
}

function phraseRank(normalizedName: string, normalizedQuery: string): number {
  if (normalizedName === normalizedQuery) return 0;
  if (normalizedName.startsWith(normalizedQuery)) return 1;
  if (normalizedName.includes(normalizedQuery)) return 2;
  return 3;
}

export function compareListSearchResults(
  normalizedQuery: string,
  left: ListSearchResult,
  right: ListSearchResult,
): number {
  return (
    phraseRank(normalizeSearchText(left.name), normalizedQuery) -
      phraseRank(normalizeSearchText(right.name), normalizedQuery) ||
    right.updatedAt.toMillis() - left.updatedAt.toMillis() ||
    left.name.localeCompare(right.name, 'pt-BR', { sensitivity: 'base' })
  );
}

export function compareCatalogSearchResults(
  normalizedQuery: string,
  left: CatalogSearchResult,
  right: CatalogSearchResult,
): number {
  return (
    phraseRank(normalizeSearchText(left.name), normalizedQuery) -
      phraseRank(normalizeSearchText(right.name), normalizedQuery) ||
    Number(right.favorite) - Number(left.favorite) ||
    Number(left.source === 'global') - Number(right.source === 'global') ||
    left.name.localeCompare(right.name, 'pt-BR', { sensitivity: 'base' })
  );
}

export function compareHistorySearchResults(
  left: HistorySearchResult,
  right: HistorySearchResult,
): number {
  return (
    right.purchasedAt.toMillis() - left.purchasedAt.toMillis() ||
    left.listId.localeCompare(right.listId) ||
    right.id.localeCompare(left.id)
  );
}
