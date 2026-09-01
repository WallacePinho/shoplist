import { normalizeSearchText, tokenizeSearchText } from '@/shared/utils';

import type { ContinueSearchInput, SearchService, StartSearchInput } from './searchService';

export const DEFAULT_SEARCH_PAGE_SIZE = 8;
export const MAX_SEARCH_PAGE_SIZE = 20;
export const MIN_SEARCH_QUERY_LENGTH = 2;
export const MAX_SEARCH_QUERY_LENGTH = 120;

export interface PreparedSearchQuery {
  readonly normalizedQuery: string;
  readonly tokens: readonly string[];
  readonly primaryPrefix: string;
}

export function prepareSearchQuery(value: string): PreparedSearchQuery {
  const normalizedQuery = normalizeSearchText(value);
  if (
    normalizedQuery.length < MIN_SEARCH_QUERY_LENGTH ||
    normalizedQuery.length > MAX_SEARCH_QUERY_LENGTH
  ) {
    throw new RangeError(
      `A busca deve ter entre ${MIN_SEARCH_QUERY_LENGTH} e ${MAX_SEARCH_QUERY_LENGTH} caracteres.`,
    );
  }
  const tokens = tokenizeSearchText(normalizedQuery);
  const primaryPrefix = [...tokens].sort(
    (left, right) => right.length - left.length || left.localeCompare(right),
  )[0];
  if (primaryPrefix === undefined) throw new Error('A busca não contém um termo pesquisável.');
  return { normalizedQuery, tokens, primaryPrefix: primaryPrefix.slice(0, 30) };
}

export function parseSearchPageSize(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_SEARCH_PAGE_SIZE) {
    throw new RangeError(`A página de busca deve ter entre 1 e ${MAX_SEARCH_PAGE_SIZE} itens.`);
  }
  return value;
}

export function startGlobalSearch(service: SearchService, input: StartSearchInput) {
  prepareSearchQuery(input.query);
  return service.search({ ...input, pageSize: parseSearchPageSize(input.pageSize) });
}

export function continueGlobalSearch(service: SearchService, input: ContinueSearchInput) {
  prepareSearchQuery(input.query);
  return service.continueSearch({ ...input, pageSize: parseSearchPageSize(input.pageSize) });
}
