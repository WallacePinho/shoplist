import type { ContinuedSearchPage, GlobalSearchPage, SearchContinuation } from '../domain';

export interface StartSearchInput {
  readonly actorUid: string;
  readonly query: string;
  readonly pageSize: number;
}

export interface ContinueSearchInput extends StartSearchInput {
  readonly continuation: SearchContinuation;
}

/**
 * Replaceable global-search boundary. Its first-party implementation uses only
 * authorized, bounded Firestore reads and can later be replaced by a dedicated
 * search backend without changing the page.
 */
export interface SearchService {
  search(input: StartSearchInput): Promise<GlobalSearchPage>;
  continueSearch(input: ContinueSearchInput): Promise<ContinuedSearchPage>;
}
