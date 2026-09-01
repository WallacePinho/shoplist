import {
  collection,
  collectionGroup,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  Timestamp,
  where,
  type DocumentSnapshot,
  type Firestore,
  type Query,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';

import type {
  ContinueSearchInput,
  SearchService,
  StartSearchInput,
} from '@/features/search/application';
import {
  catalogCandidateTokens,
  compareCatalogSearchResults,
  compareHistorySearchResults,
  compareListSearchResults,
  historyCandidateTokens,
  listCandidateTokens,
  matchesSearchTokenPrefixes,
  parseSearchPageSize,
  prepareSearchQuery,
  type CatalogSearchCursor,
  type CatalogSearchPage,
  type CatalogSearchResult,
  type ContinuedSearchPage,
  type GlobalSearchPage,
  type HistoryRecordPosition,
  type HistorySearchCursor,
  type HistorySearchPage,
  type HistorySearchResult,
  type ListSearchPage,
  type ListSearchResult,
  type SearchMembershipPosition,
  type SearchSnapshotMetadata,
} from '@/features/search';
import type { AppList, CatalogItem, PriceRecord } from '@/shared/types';
import { entityIdSchema } from '@/shared/validation/primitives';

import {
  appListConverter,
  catalogItemConverter,
  listMemberConverter,
  personalCatalogItemConverter,
  priceRecordConverter,
  type PersistedListMember,
} from '../converters';
import { firestorePaths } from './paths';

const LIST_CANDIDATE_MULTIPLIER = 4;
const MAX_LIST_CANDIDATES = 48;
const CATALOG_CANDIDATE_MULTIPLIER = 4;
const MAX_CATALOG_CANDIDATES = 80;
const HISTORY_MEMBERSHIP_BATCH_SIZE = 6;
const MAX_HISTORY_CANDIDATES_PER_LIST = 16;

interface MembershipBatch extends SearchSnapshotMetadata {
  readonly documents: readonly QueryDocumentSnapshot<PersistedListMember>[];
  readonly hasMore: boolean;
}

interface ListReadResult {
  readonly membership: QueryDocumentSnapshot<PersistedListMember>;
  readonly snapshot: DocumentSnapshot<AppList> | null;
}

interface HistorySource extends SearchSnapshotMetadata {
  readonly listId: string;
  readonly documents: readonly QueryDocumentSnapshot<PriceRecord>[];
  readonly hasMore: boolean;
  readonly permissionRevoked: boolean;
}

function isPermissionDenied(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  const code = String((error as { readonly code: unknown }).code);
  return code === 'permission-denied' || code.endsWith('/permission-denied');
}

function mergeMetadata(values: readonly SearchSnapshotMetadata[]): SearchSnapshotMetadata {
  return {
    fromCache: values.some((value) => value.fromCache),
    hasPendingWrites: values.some((value) => value.hasPendingWrites),
  };
}

function timestamp(seconds: number, nanoseconds: number, label: string): Timestamp {
  if (
    !Number.isSafeInteger(seconds) ||
    !Number.isSafeInteger(nanoseconds) ||
    nanoseconds < 0 ||
    nanoseconds >= 1_000_000_000
  ) {
    throw new Error(`${label} inválido.`);
  }
  return new Timestamp(seconds, nanoseconds);
}

function membershipListId(document: QueryDocumentSnapshot<PersistedListMember>): string {
  const listDocument = document.ref.parent.parent;
  if (listDocument === null || listDocument.parent.id !== firestorePaths.lists) {
    throw new Error('Membership encontrada fora de uma lista válida.');
  }
  return entityIdSchema.parse(listDocument.id);
}

function membershipPosition(
  document: QueryDocumentSnapshot<PersistedListMember>,
): SearchMembershipPosition {
  const joinedAt = document.data().joinedAt;
  return {
    joinedAtSeconds: joinedAt.seconds,
    joinedAtNanoseconds: joinedAt.nanoseconds,
    documentPath: document.ref.path,
  };
}

function historyPosition(document: QueryDocumentSnapshot<PriceRecord>): HistoryRecordPosition {
  const purchasedAt = document.data().purchasedAt;
  return {
    purchasedAtSeconds: purchasedAt.seconds,
    purchasedAtNanoseconds: purchasedAt.nanoseconds,
    documentId: document.id,
  };
}

function catalogResult(item: CatalogItem): CatalogSearchResult {
  return {
    type: 'catalog_item',
    id: item.id,
    source: item.source,
    name: item.name,
    categoryId: item.categoryId ?? null,
    defaultUnitLabel:
      item.defaultUnit === null || item.defaultUnit === undefined
        ? null
        : `${item.defaultUnit.name} (${item.defaultUnit.abbreviation})`,
    favorite: item.favorite === true,
  };
}

function historyResult(record: PriceRecord): HistorySearchResult {
  return {
    type: 'price_history',
    id: record.id,
    listId: record.listId,
    purchaseSessionId: record.purchaseSessionId,
    listNameSnapshot: record.listNameSnapshot,
    itemNameSnapshot: record.itemNameSnapshot,
    storeNameSnapshot: record.storeNameSnapshot ?? null,
    unitPriceCents: record.unitPriceCents ?? null,
    totalPriceCents: record.totalPriceCents,
    purchasedAt: record.purchasedAt,
  };
}

export class FirestoreSearchAuthorizationError extends Error {
  readonly code = 'permission-denied';

  constructor() {
    super('A busca só pode consultar os dados do usuário autenticado.');
    this.name = 'FirestoreSearchAuthorizationError';
  }
}

/**
 * Bounded Firestore search. Rules remain defense in depth: memberships are
 * discovered first and no list or history collection-group query is attempted.
 */
export class FirestoreSearchService implements SearchService {
  constructor(
    private readonly firestore: Firestore,
    private readonly authenticatedUid: string,
  ) {
    entityIdSchema.parse(authenticatedUid);
  }

  async search(input: StartSearchInput): Promise<GlobalSearchPage> {
    this.assertActor(input.actorUid);
    const prepared = prepareSearchQuery(input.query);
    const pageSize = parseSearchPageSize(input.pageSize);
    const listCandidateLimit = Math.min(
      MAX_LIST_CANDIDATES,
      Math.max(HISTORY_MEMBERSHIP_BATCH_SIZE, pageSize * LIST_CANDIDATE_MULTIPLIER),
    );

    const [memberships, catalog] = await Promise.all([
      this.readMembershipBatch(null, listCandidateLimit),
      this.searchCatalog(
        prepared.normalizedQuery,
        prepared.tokens,
        prepared.primaryPrefix,
        pageSize,
      ),
    ]);
    const historyMemberships = memberships.documents.slice(0, HISTORY_MEMBERSHIP_BATCH_SIZE);
    const historyBatch: MembershipBatch = {
      documents: historyMemberships,
      hasMore: memberships.hasMore || memberships.documents.length > historyMemberships.length,
      fromCache: memberships.fromCache,
      hasPendingWrites: memberships.hasPendingWrites,
    };
    const [lists, history] = await Promise.all([
      this.searchListsFromMemberships(
        prepared.normalizedQuery,
        prepared.tokens,
        pageSize,
        memberships,
      ),
      this.searchInitialHistory(
        prepared.normalizedQuery,
        prepared.tokens,
        prepared.primaryPrefix,
        pageSize,
        historyBatch,
      ),
    ]);
    const metadata = mergeMetadata([lists, catalog, history]);
    return {
      query: prepared.normalizedQuery,
      lists,
      catalog,
      history,
      ...metadata,
    };
  }

  async continueSearch(input: ContinueSearchInput): Promise<ContinuedSearchPage> {
    this.assertActor(input.actorUid);
    const prepared = prepareSearchQuery(input.query);
    const pageSize = parseSearchPageSize(input.pageSize);

    switch (input.continuation.section) {
      case 'lists': {
        this.assertQueryKey(input.continuation.cursor.queryKey, prepared.normalizedQuery);
        const candidateLimit = Math.min(MAX_LIST_CANDIDATES, pageSize * LIST_CANDIDATE_MULTIPLIER);
        const memberships = await this.readMembershipBatch(
          input.continuation.cursor.membershipPosition,
          candidateLimit,
        );
        return {
          section: 'lists',
          page: await this.searchListsFromMemberships(
            prepared.normalizedQuery,
            prepared.tokens,
            pageSize,
            memberships,
          ),
        };
      }
      case 'catalog':
        this.assertQueryKey(input.continuation.cursor.queryKey, prepared.normalizedQuery);
        return {
          section: 'catalog',
          page: await this.searchCatalog(
            prepared.normalizedQuery,
            prepared.tokens,
            prepared.primaryPrefix,
            pageSize,
            input.continuation.cursor,
          ),
        };
      case 'history':
        this.assertQueryKey(input.continuation.cursor.queryKey, prepared.normalizedQuery);
        return {
          section: 'history',
          page: await this.continueHistory(
            prepared.normalizedQuery,
            prepared.tokens,
            prepared.primaryPrefix,
            pageSize,
            input.continuation.cursor,
          ),
        };
    }
  }

  private assertActor(actorUid: string): void {
    if (entityIdSchema.parse(actorUid) !== this.authenticatedUid) {
      throw new FirestoreSearchAuthorizationError();
    }
  }

  private assertQueryKey(cursorQueryKey: string, normalizedQuery: string): void {
    if (cursorQueryKey !== normalizedQuery) {
      throw new Error('O cursor não pertence a esta busca.');
    }
  }

  private validateMembershipPosition(position: SearchMembershipPosition): void {
    timestamp(position.joinedAtSeconds, position.joinedAtNanoseconds, 'Cursor de membership');
    const segments = position.documentPath.split('/');
    if (
      segments.length !== 4 ||
      segments[0] !== firestorePaths.lists ||
      segments[2] !== 'members' ||
      segments[3] !== this.authenticatedUid
    ) {
      throw new Error('Cursor de membership inválido.');
    }
    entityIdSchema.parse(segments[1]);
  }

  private async readMembershipBatch(
    position: SearchMembershipPosition | null,
    resultLimit: number,
  ): Promise<MembershipBatch> {
    if (position !== null) this.validateMembershipPosition(position);
    const constraints: QueryConstraint[] = [
      where('uid', '==', this.authenticatedUid),
      orderBy('joinedAt', 'desc'),
      orderBy(documentId(), 'desc'),
    ];
    if (position !== null) {
      constraints.push(
        startAfter(
          timestamp(position.joinedAtSeconds, position.joinedAtNanoseconds, 'Cursor de membership'),
          position.documentPath,
        ),
      );
    }
    constraints.push(limit(resultLimit + 1));
    const sourceQuery = query(
      collectionGroup(this.firestore, 'members').withConverter(listMemberConverter),
      ...constraints,
    );
    const snapshot = await getDocs(sourceQuery);
    return {
      documents: snapshot.docs.slice(0, resultLimit),
      hasMore: snapshot.docs.length > resultLimit,
      fromCache: snapshot.metadata.fromCache,
      hasPendingWrites: snapshot.metadata.hasPendingWrites,
    };
  }

  private async searchListsFromMemberships(
    normalizedQuery: string,
    queryTokens: readonly string[],
    pageSize: number,
    memberships: MembershipBatch,
  ): Promise<ListSearchPage> {
    const settled = await Promise.allSettled(
      memberships.documents.map(async (membership): Promise<ListReadResult> => {
        const listId = membershipListId(membership);
        const snapshot = await getDoc(
          doc(this.firestore, firestorePaths.list(listId)).withConverter(appListConverter),
        );
        return { membership, snapshot };
      }),
    );
    const reads: ListReadResult[] = [];
    for (let index = 0; index < settled.length; index += 1) {
      const result = settled[index];
      const membership = memberships.documents[index];
      if (result === undefined || membership === undefined) continue;
      if (result.status === 'fulfilled') reads.push(result.value);
      else if (isPermissionDenied(result.reason)) reads.push({ membership, snapshot: null });
      else throw result.reason;
    }

    const results: ListSearchResult[] = [];
    let lastScannedIndex = -1;
    for (let index = 0; index < reads.length; index += 1) {
      const read = reads[index];
      if (read === undefined) continue;
      lastScannedIndex = index;
      if (read.snapshot?.exists()) {
        const list = read.snapshot.data();
        if (
          list.deletedAt == null &&
          matchesSearchTokenPrefixes(queryTokens, listCandidateTokens(list))
        ) {
          results.push({
            type: 'list',
            id: list.id,
            name: list.name,
            description: list.description ?? null,
            categoryNameSnapshot: list.categoryNameSnapshot ?? null,
            listType: list.type,
            status: list.status,
            currentUserRole: read.membership.data().role,
            updatedAt: list.updatedAt,
          });
        }
      }
      if (results.length === pageSize) break;
    }

    const lastScanned = memberships.documents[lastScannedIndex];
    const hasUnscannedMemberships =
      lastScannedIndex >= 0 &&
      (lastScannedIndex < memberships.documents.length - 1 || memberships.hasMore);
    const snapshots = reads.flatMap((read) => (read.snapshot === null ? [] : [read.snapshot]));
    return {
      results: results.sort((left, right) =>
        compareListSearchResults(normalizedQuery, left, right),
      ),
      nextCursor:
        hasUnscannedMemberships && lastScanned !== undefined
          ? { queryKey: normalizedQuery, membershipPosition: membershipPosition(lastScanned) }
          : null,
      fromCache: memberships.fromCache || snapshots.some((snapshot) => snapshot.metadata.fromCache),
      hasPendingWrites:
        memberships.hasPendingWrites ||
        snapshots.some((snapshot) => snapshot.metadata.hasPendingWrites),
    };
  }

  private catalogQuery(
    source: 'global' | 'personal',
    primaryPrefix: string,
    resultLimit: number,
    cursor: CatalogSearchCursor | null,
  ): Query<CatalogItem> {
    const constraints: QueryConstraint[] = [];
    if (source === 'personal') constraints.push(where('deletedAt', '==', null));
    constraints.push(
      where('archived', '==', false),
      where('searchPrefixes', 'array-contains', primaryPrefix),
      orderBy('normalizedName', 'asc'),
      orderBy(documentId(), 'asc'),
    );
    if (cursor?.normalizedName !== null && cursor?.normalizedName !== undefined) {
      if (cursor.documentId === null) throw new Error('Cursor de catálogo inválido.');
      entityIdSchema.parse(cursor.documentId);
      constraints.push(startAfter(cursor.normalizedName, cursor.documentId));
    } else if (cursor?.documentId !== null && cursor?.documentId !== undefined) {
      throw new Error('Cursor de catálogo inválido.');
    }
    constraints.push(limit(resultLimit + 1));
    if (source === 'personal') {
      return query(
        collection(
          this.firestore,
          firestorePaths.personalCatalog(this.authenticatedUid),
        ).withConverter(personalCatalogItemConverter),
        ...constraints,
      );
    }
    return query(
      collection(this.firestore, firestorePaths.globalCatalog).withConverter(catalogItemConverter),
      ...constraints,
    );
  }

  private async searchCatalog(
    normalizedQuery: string,
    queryTokens: readonly string[],
    primaryPrefix: string,
    pageSize: number,
    initialCursor: CatalogSearchCursor | null = null,
  ): Promise<CatalogSearchPage> {
    const candidateLimit = Math.min(
      MAX_CATALOG_CANDIDATES,
      pageSize * CATALOG_CANDIDATE_MULTIPLIER,
    );
    let source: 'personal' | 'global' = initialCursor?.source ?? 'personal';
    let cursor = initialCursor;
    const results: CatalogSearchResult[] = [];
    const metadata: SearchSnapshotMetadata[] = [];

    for (let sourceReads = 0; sourceReads < 2 && results.length < pageSize; sourceReads += 1) {
      if (cursor !== null) this.assertQueryKey(cursor.queryKey, normalizedQuery);
      const snapshot = await getDocs(
        this.catalogQuery(source, primaryPrefix, candidateLimit, cursor),
      );
      metadata.push({
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
      });
      const documents = snapshot.docs.slice(0, candidateLimit);
      let lastScannedIndex = -1;
      for (let index = 0; index < documents.length; index += 1) {
        const document = documents[index];
        if (document === undefined) continue;
        lastScannedIndex = index;
        const item = document.data();
        if (matchesSearchTokenPrefixes(queryTokens, catalogCandidateTokens(item))) {
          results.push(catalogResult(item));
        }
        if (results.length === pageSize) break;
      }

      const lastScanned = documents[lastScannedIndex];
      const hasMoreInSource =
        lastScannedIndex >= 0 &&
        (lastScannedIndex < documents.length - 1 || snapshot.docs.length > candidateLimit);
      if (hasMoreInSource && lastScanned !== undefined) {
        const pageMetadata = mergeMetadata(metadata);
        return {
          results: results.sort((left, right) =>
            compareCatalogSearchResults(normalizedQuery, left, right),
          ),
          nextCursor: {
            queryKey: normalizedQuery,
            source,
            normalizedName: lastScanned.data().normalizedName,
            documentId: lastScanned.id,
          },
          ...pageMetadata,
        };
      }

      if (source === 'global') {
        const pageMetadata = mergeMetadata(metadata);
        return {
          results: results.sort((left, right) =>
            compareCatalogSearchResults(normalizedQuery, left, right),
          ),
          nextCursor: null,
          ...pageMetadata,
        };
      }
      source = 'global';
      cursor = {
        queryKey: normalizedQuery,
        source: 'global',
        normalizedName: null,
        documentId: null,
      };
      if (results.length === pageSize) {
        const pageMetadata = mergeMetadata(metadata);
        return {
          results: results.sort((left, right) =>
            compareCatalogSearchResults(normalizedQuery, left, right),
          ),
          nextCursor: cursor,
          ...pageMetadata,
        };
      }
    }

    const pageMetadata = mergeMetadata(metadata);
    return {
      results: results.sort((left, right) =>
        compareCatalogSearchResults(normalizedQuery, left, right),
      ),
      nextCursor: null,
      ...pageMetadata,
    };
  }

  private async searchInitialHistory(
    normalizedQuery: string,
    queryTokens: readonly string[],
    primaryPrefix: string,
    pageSize: number,
    memberships: MembershipBatch,
  ): Promise<HistorySearchPage> {
    const lastMembership = memberships.documents.at(-1);
    if (lastMembership === undefined) {
      return {
        results: [],
        nextCursor: null,
        fromCache: memberships.fromCache,
        hasPendingWrites: memberships.hasPendingWrites,
      };
    }
    const cursor: HistorySearchCursor = {
      queryKey: normalizedQuery,
      membershipPosition: membershipPosition(lastMembership),
      hasMoreMemberships: memberships.hasMore,
      activeListIds: memberships.documents.map(membershipListId),
      exhaustedListIds: [],
      positionsByListId: {},
    };
    return this.searchHistoryWindow(
      normalizedQuery,
      queryTokens,
      primaryPrefix,
      pageSize,
      cursor,
      memberships,
    );
  }

  private validateHistoryCursor(cursor: HistorySearchCursor, normalizedQuery: string): void {
    this.assertQueryKey(cursor.queryKey, normalizedQuery);
    this.validateMembershipPosition(cursor.membershipPosition);
    if (cursor.activeListIds.length > HISTORY_MEMBERSHIP_BATCH_SIZE) {
      throw new Error('Cursor de histórico contém listas demais.');
    }
    const active = new Set(cursor.activeListIds.map((listId) => entityIdSchema.parse(listId)));
    for (const listId of cursor.exhaustedListIds) {
      if (!active.has(listId)) throw new Error('Cursor de histórico inválido.');
    }
    for (const [listId, position] of Object.entries(cursor.positionsByListId)) {
      if (!active.has(listId)) throw new Error('Cursor de histórico inválido.');
      entityIdSchema.parse(position.documentId);
      timestamp(position.purchasedAtSeconds, position.purchasedAtNanoseconds, 'Cursor de preço');
    }
  }

  private async continueHistory(
    normalizedQuery: string,
    queryTokens: readonly string[],
    primaryPrefix: string,
    pageSize: number,
    originalCursor: HistorySearchCursor,
  ): Promise<HistorySearchPage> {
    this.validateHistoryCursor(originalCursor, normalizedQuery);
    const exhausted = new Set(originalCursor.exhaustedListIds);
    const remaining = originalCursor.activeListIds.filter((listId) => !exhausted.has(listId));
    if (remaining.length > 0) {
      return this.searchHistoryWindow(
        normalizedQuery,
        queryTokens,
        primaryPrefix,
        pageSize,
        originalCursor,
        { fromCache: false, hasPendingWrites: false },
      );
    }
    if (!originalCursor.hasMoreMemberships) {
      return { results: [], nextCursor: null, fromCache: false, hasPendingWrites: false };
    }

    const memberships = await this.readMembershipBatch(
      originalCursor.membershipPosition,
      HISTORY_MEMBERSHIP_BATCH_SIZE,
    );
    const lastMembership = memberships.documents.at(-1);
    if (lastMembership === undefined) {
      return {
        results: [],
        nextCursor: null,
        fromCache: memberships.fromCache,
        hasPendingWrites: memberships.hasPendingWrites,
      };
    }
    const nextCursor: HistorySearchCursor = {
      queryKey: normalizedQuery,
      membershipPosition: membershipPosition(lastMembership),
      hasMoreMemberships: memberships.hasMore,
      activeListIds: memberships.documents.map(membershipListId),
      exhaustedListIds: [],
      positionsByListId: {},
    };
    return this.searchHistoryWindow(
      normalizedQuery,
      queryTokens,
      primaryPrefix,
      pageSize,
      nextCursor,
      memberships,
    );
  }

  private priceHistoryQuery(
    listId: string,
    primaryPrefix: string,
    resultLimit: number,
    position: HistoryRecordPosition | undefined,
  ): Query<PriceRecord> {
    const constraints: QueryConstraint[] = [
      where('searchPrefixes', 'array-contains', primaryPrefix),
      orderBy('purchasedAt', 'desc'),
      orderBy(documentId(), 'desc'),
    ];
    if (position !== undefined) {
      entityIdSchema.parse(position.documentId);
      constraints.push(
        startAfter(
          timestamp(
            position.purchasedAtSeconds,
            position.purchasedAtNanoseconds,
            'Cursor de preço',
          ),
          position.documentId,
        ),
      );
    }
    constraints.push(limit(resultLimit + 1));
    return query(
      collection(this.firestore, firestorePaths.priceRecords(listId)).withConverter(
        priceRecordConverter,
      ),
      ...constraints,
    );
  }

  private async readHistorySources(
    listIds: readonly string[],
    positions: Readonly<Record<string, HistoryRecordPosition>>,
    primaryPrefix: string,
    candidateLimit: number,
  ): Promise<readonly HistorySource[]> {
    const settled = await Promise.allSettled(
      listIds.map(async (listId): Promise<HistorySource> => {
        const snapshot = await getDocs(
          this.priceHistoryQuery(listId, primaryPrefix, candidateLimit, positions[listId]),
        );
        return {
          listId,
          documents: snapshot.docs.slice(0, candidateLimit),
          hasMore: snapshot.docs.length > candidateLimit,
          permissionRevoked: false,
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        };
      }),
    );
    return settled.map((result, index) => {
      if (result.status === 'fulfilled') return result.value;
      if (!isPermissionDenied(result.reason)) throw result.reason;
      const listId = listIds[index];
      if (listId === undefined) throw new Error('Fonte de histórico inválida.');
      return {
        listId,
        documents: [],
        hasMore: false,
        permissionRevoked: true,
        fromCache: false,
        hasPendingWrites: false,
      };
    });
  }

  private async searchHistoryWindow(
    normalizedQuery: string,
    queryTokens: readonly string[],
    primaryPrefix: string,
    pageSize: number,
    cursor: HistorySearchCursor,
    membershipMetadata: SearchSnapshotMetadata,
  ): Promise<HistorySearchPage> {
    this.validateHistoryCursor(cursor, normalizedQuery);
    const exhausted = new Set(cursor.exhaustedListIds);
    const activeListIds = cursor.activeListIds.filter((listId) => !exhausted.has(listId));
    if (activeListIds.length === 0) {
      return {
        results: [],
        nextCursor: cursor.hasMoreMemberships ? cursor : null,
        ...membershipMetadata,
      };
    }
    const candidateLimit = Math.min(
      MAX_HISTORY_CANDIDATES_PER_LIST,
      Math.max(4, Math.ceil(pageSize / activeListIds.length) * 3),
    );
    const sources = await this.readHistorySources(
      activeListIds,
      cursor.positionsByListId,
      primaryPrefix,
      candidateLimit,
    );
    const matching = sources
      .flatMap((source) =>
        source.documents
          .filter((document) =>
            matchesSearchTokenPrefixes(queryTokens, historyCandidateTokens(document.data())),
          )
          .map((document) => historyResult(document.data())),
      )
      .sort(compareHistorySearchResults);
    const results = matching.slice(0, pageSize);
    const selectedKeys = new Set(results.map((result) => `${result.listId}/${result.id}`));
    const positionsByListId: Record<string, HistoryRecordPosition> = {
      ...cursor.positionsByListId,
    };

    for (const source of sources) {
      if (source.permissionRevoked) {
        exhausted.add(source.listId);
        continue;
      }
      const firstUnselectedMatch = source.documents.findIndex((document) => {
        const record = document.data();
        return (
          matchesSearchTokenPrefixes(queryTokens, historyCandidateTokens(record)) &&
          !selectedKeys.has(`${record.listId}/${record.id}`)
        );
      });
      const safeIndex =
        firstUnselectedMatch === -1 ? source.documents.length - 1 : firstUnselectedMatch - 1;
      const safeDocument = source.documents[safeIndex];
      if (safeDocument !== undefined)
        positionsByListId[source.listId] = historyPosition(safeDocument);
      if (firstUnselectedMatch === -1 && !source.hasMore) exhausted.add(source.listId);
    }

    const hasCurrentWindowMore = cursor.activeListIds.some((listId) => !exhausted.has(listId));
    const nextCursor: HistorySearchCursor | null =
      hasCurrentWindowMore || cursor.hasMoreMemberships
        ? {
            ...cursor,
            exhaustedListIds: [...exhausted].sort(),
            positionsByListId,
          }
        : null;
    const metadata = mergeMetadata([membershipMetadata, ...sources]);
    return { results, nextCursor, ...metadata };
  }
}
