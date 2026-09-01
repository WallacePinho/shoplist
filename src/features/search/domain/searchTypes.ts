import type {
  CatalogSource,
  DomainTimestamp,
  ListRole,
  ListStatus,
  ListType,
} from '@/shared/types';

export const SEARCH_SECTIONS = ['lists', 'catalog', 'history'] as const;

export type SearchSection = (typeof SEARCH_SECTIONS)[number];

export interface SearchSnapshotMetadata {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface ListSearchResult {
  readonly type: 'list';
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly categoryNameSnapshot: string | null;
  readonly listType: ListType;
  readonly status: ListStatus;
  readonly currentUserRole: ListRole;
  readonly updatedAt: DomainTimestamp;
}

export interface CatalogSearchResult {
  readonly type: 'catalog_item';
  readonly id: string;
  readonly source: CatalogSource;
  readonly name: string;
  readonly categoryId: string | null;
  readonly defaultUnitLabel: string | null;
  readonly favorite: boolean;
}

export interface HistorySearchResult {
  readonly type: 'price_history';
  readonly id: string;
  readonly listId: string;
  readonly purchaseSessionId: string;
  readonly listNameSnapshot: string;
  readonly itemNameSnapshot: string;
  readonly storeNameSnapshot: string | null;
  readonly unitPriceCents: number | null;
  readonly totalPriceCents: number | null;
  readonly purchasedAt: DomainTimestamp;
}

/** Stable, Firestore-independent position inside the membership collection group. */
export interface SearchMembershipPosition {
  readonly joinedAtSeconds: number;
  readonly joinedAtNanoseconds: number;
  readonly documentPath: string;
}

export interface ListSearchCursor {
  readonly queryKey: string;
  readonly membershipPosition: SearchMembershipPosition;
}

export interface CatalogSearchCursor {
  readonly queryKey: string;
  readonly source: CatalogSource;
  /** Both values are null when the next source has not been read yet. */
  readonly normalizedName: string | null;
  readonly documentId: string | null;
}

export interface HistoryRecordPosition {
  readonly purchasedAtSeconds: number;
  readonly purchasedAtNanoseconds: number;
  readonly documentId: string;
}

/**
 * A history page fans out only over this bounded membership window. Once every
 * list in the window is exhausted, the next call advances membership discovery.
 */
export interface HistorySearchCursor {
  readonly queryKey: string;
  readonly membershipPosition: SearchMembershipPosition;
  readonly hasMoreMemberships: boolean;
  readonly activeListIds: readonly string[];
  readonly exhaustedListIds: readonly string[];
  readonly positionsByListId: Readonly<Record<string, HistoryRecordPosition>>;
}

export interface SearchSectionPage<TResult, TCursor> extends SearchSnapshotMetadata {
  readonly results: readonly TResult[];
  readonly nextCursor: TCursor | null;
}

export type ListSearchPage = SearchSectionPage<ListSearchResult, ListSearchCursor>;
export type CatalogSearchPage = SearchSectionPage<CatalogSearchResult, CatalogSearchCursor>;
export type HistorySearchPage = SearchSectionPage<HistorySearchResult, HistorySearchCursor>;

export interface GlobalSearchPage extends SearchSnapshotMetadata {
  readonly query: string;
  readonly lists: ListSearchPage;
  readonly catalog: CatalogSearchPage;
  readonly history: HistorySearchPage;
}

export type SearchContinuation =
  | { readonly section: 'lists'; readonly cursor: ListSearchCursor }
  | { readonly section: 'catalog'; readonly cursor: CatalogSearchCursor }
  | { readonly section: 'history'; readonly cursor: HistorySearchCursor };

export type ContinuedSearchPage =
  | { readonly section: 'lists'; readonly page: ListSearchPage }
  | { readonly section: 'catalog'; readonly page: CatalogSearchPage }
  | { readonly section: 'history'; readonly page: HistorySearchPage };
