import {
  collection,
  collectionGroup,
  documentId,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  Timestamp,
  where,
  type DocumentData,
  type Firestore,
  type Query,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';

import type {
  HistoryRepository,
  ListPriceHistoryInput,
  ListPurchaseHistoryInput,
  ListPurchaseItemsInput,
} from '@/features/history/application';
import type {
  HistoryCursorPosition,
  HistoryPageCursor,
  PriceHistoryPage,
  PurchaseHistoryPage,
  PurchaseItemsPage,
} from '@/features/history/domain';
import { matchesPriceRecordSearch } from '@/features/history/domain';
import type { DomainTimestamp, PriceRecord, PurchaseSession } from '@/shared/types';
import { normalizeSearchText, tokenizeSearchText } from '@/shared/utils';
import { entityIdSchema } from '@/shared/validation/primitives';

import {
  listMemberConverter,
  priceRecordConverter,
  purchaseHistoryRecordFromSession,
  purchaseSessionConverter,
  type PersistedListMember,
} from '../converters';
import { firestorePaths } from './paths';

interface PageSource<T> {
  readonly listId: string;
  readonly values: readonly T[];
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
  readonly exhausted: boolean;
}

interface MergeableHistoryDocument {
  readonly id: string;
  readonly listId: string;
  readonly purchasedAt: DomainTimestamp;
}

interface MembershipDiscovery {
  readonly listIds: readonly string[];
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

function membershipListId(snapshot: QueryDocumentSnapshot<PersistedListMember>): string {
  const listDocument = snapshot.ref.parent.parent;
  if (listDocument === null || listDocument.parent.id !== firestorePaths.lists) {
    throw new Error('Membership encontrada fora de uma lista válida.');
  }
  return listDocument.id;
}

function timestampFromPosition(position: HistoryCursorPosition): Timestamp {
  if (
    !Number.isSafeInteger(position.seconds) ||
    !Number.isSafeInteger(position.nanoseconds) ||
    position.nanoseconds < 0 ||
    position.nanoseconds >= 1_000_000_000
  ) {
    throw new Error('Cursor de histórico inválido.');
  }
  entityIdSchema.parse(position.documentId);
  return new Timestamp(position.seconds, position.nanoseconds);
}

function positionFromDocument(document: MergeableHistoryDocument): HistoryCursorPosition {
  return {
    seconds: document.purchasedAt.seconds,
    nanoseconds: document.purchasedAt.nanoseconds,
    documentId: document.id,
  };
}

function compareHistoryDocuments(
  left: MergeableHistoryDocument,
  right: MergeableHistoryDocument,
): number {
  return (
    right.purchasedAt.toMillis() - left.purchasedAt.toMillis() ||
    left.listId.localeCompare(right.listId) ||
    right.id.localeCompare(left.id)
  );
}

function isPermissionDenied(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  const code = String((error as { readonly code: unknown }).code);
  return code === 'permission-denied' || code.endsWith('/permission-denied');
}

function assertCursor(cursor: HistoryPageCursor | null | undefined, queryKey: string): void {
  if (cursor === null || cursor === undefined) return;
  if (cursor.queryKey !== queryKey) {
    throw new Error('O cursor não pertence a esta consulta de histórico.');
  }
  const allowed = new Set(cursor.accessibleListIds);
  if (allowed.size !== cursor.accessibleListIds.length) {
    throw new Error('O cursor contém listas duplicadas.');
  }
  for (const listId of allowed) entityIdSchema.parse(listId);
  for (const [listId, position] of Object.entries(cursor.positionsByListId)) {
    if (!allowed.has(listId)) throw new Error('O cursor contém uma lista inesperada.');
    entityIdSchema.parse(listId);
    timestampFromPosition(position);
  }
}

function priceQueryKey(searchTerm: string, productKey: string | undefined): string {
  if (productKey !== undefined) return `prices:product:${productKey}`;
  if (searchTerm.length > 0) return `prices:search:${searchTerm}`;
  return 'prices:recent';
}

export class FirestoreHistoryRepository implements HistoryRepository {
  constructor(
    private readonly firestore: Firestore,
    private readonly authenticatedUid: string,
  ) {
    entityIdSchema.parse(authenticatedUid);
  }

  async listPurchases(input: ListPurchaseHistoryInput): Promise<PurchaseHistoryPage> {
    this.assertActor(input.actorUid);
    const queryKey = 'purchases';
    assertCursor(input.cursor, queryKey);
    const memberships = await this.resolveMemberships(input.cursor);
    const sources = await this.readAuthorizedLists(
      memberships.listIds,
      (listId) =>
        this.purchaseQuery(listId, input.pageSize, input.cursor?.positionsByListId[listId]),
      (snapshot) => snapshot.docs.map((entry) => purchaseHistoryRecordFromSession(entry.data())),
      input.pageSize + 1,
    );
    const merged = this.mergeCrossListPage(
      sources,
      input.pageSize,
      queryKey,
      memberships.listIds,
      input.cursor?.positionsByListId ?? {},
    );
    return {
      purchases: merged.values,
      nextCursor: merged.nextCursor,
      fromCache: memberships.fromCache || sources.some((source) => source.fromCache),
      hasPendingWrites:
        memberships.hasPendingWrites || sources.some((source) => source.hasPendingWrites),
    };
  }

  async listPrices(input: ListPriceHistoryInput): Promise<PriceHistoryPage> {
    this.assertActor(input.actorUid);
    const searchTerm = normalizeSearchText(input.searchTerm ?? '');
    const productKey = input.productKey?.trim();
    const queryKey = priceQueryKey(searchTerm, productKey);
    assertCursor(input.cursor, queryKey);
    const memberships = await this.resolveMemberships(input.cursor);
    const sources = await this.readAuthorizedPriceLists(
      memberships.listIds,
      input.pageSize,
      input.cursor?.positionsByListId ?? {},
      searchTerm,
      productKey,
    );
    const merged = this.mergeCrossListPage(
      sources,
      input.pageSize,
      queryKey,
      memberships.listIds,
      input.cursor?.positionsByListId ?? {},
    );
    return {
      records: merged.values,
      nextCursor: merged.nextCursor,
      fromCache: memberships.fromCache || sources.some((source) => source.fromCache),
      hasPendingWrites:
        memberships.hasPendingWrites || sources.some((source) => source.hasPendingWrites),
    };
  }

  async listPurchaseItems(input: ListPurchaseItemsInput): Promise<PurchaseItemsPage> {
    this.assertActor(input.actorUid);
    const listId = entityIdSchema.parse(input.listId);
    const sessionId = entityIdSchema.parse(input.purchaseSessionId);
    const constraints: QueryConstraint[] = [
      where('purchaseSessionId', '==', sessionId),
      orderBy('itemNameSnapshot', 'asc'),
      orderBy(documentId(), 'asc'),
    ];
    if (input.cursor !== null && input.cursor !== undefined) {
      entityIdSchema.parse(input.cursor.documentId);
      constraints.push(startAfter(input.cursor.itemNameSnapshot, input.cursor.documentId));
    }
    constraints.push(limit(input.pageSize + 1));
    const sourceQuery = query(
      collection(this.firestore, firestorePaths.priceRecords(listId)).withConverter(
        priceRecordConverter,
      ),
      ...constraints,
    );
    const snapshot = await getDocs(sourceQuery);
    const records = snapshot.docs.slice(0, input.pageSize).map((entry) => entry.data());
    const last = records.at(-1);
    return {
      records,
      nextCursor:
        snapshot.docs.length > input.pageSize && last !== undefined
          ? { itemNameSnapshot: last.itemNameSnapshot, documentId: last.id }
          : null,
      fromCache: snapshot.metadata.fromCache,
      hasPendingWrites: snapshot.metadata.hasPendingWrites,
    };
  }

  private assertActor(actorUid: string): void {
    if (entityIdSchema.parse(actorUid) !== this.authenticatedUid) {
      throw new Error('O histórico só pode ser consultado pelo usuário autenticado.');
    }
  }

  private async resolveMemberships(
    cursor: HistoryPageCursor | null | undefined,
  ): Promise<MembershipDiscovery> {
    if (cursor !== null && cursor !== undefined) {
      return {
        listIds: cursor.accessibleListIds,
        fromCache: false,
        hasPendingWrites: false,
      };
    }
    const membershipsQuery = query(
      collectionGroup(this.firestore, 'members').withConverter(listMemberConverter),
      where('uid', '==', this.authenticatedUid),
    );
    const snapshot = await getDocs(membershipsQuery);
    return {
      listIds: [...new Set(snapshot.docs.map(membershipListId))].sort(),
      fromCache: snapshot.metadata.fromCache,
      hasPendingWrites: snapshot.metadata.hasPendingWrites,
    };
  }

  private purchaseQuery(
    listId: string,
    pageSize: number,
    position: HistoryCursorPosition | undefined,
  ): Query<PurchaseSession> {
    const constraints: QueryConstraint[] = [
      where('status', '==', 'completed'),
      orderBy('completedAt', 'desc'),
      orderBy(documentId(), 'desc'),
    ];
    if (position !== undefined) {
      constraints.push(startAfter(timestampFromPosition(position), position.documentId));
    }
    constraints.push(limit(pageSize + 1));
    return query(
      collection(this.firestore, firestorePaths.purchaseSessions(listId)).withConverter(
        purchaseSessionConverter,
      ),
      ...constraints,
    );
  }

  private priceQuery(
    listId: string,
    pageSize: number,
    position: HistoryCursorPosition | undefined,
    searchTerm: string,
    productKey: string | undefined,
  ): Query<PriceRecord> {
    const constraints: QueryConstraint[] = [];
    if (productKey !== undefined) constraints.push(where('productKey', '==', productKey));
    else if (searchTerm.length > 0) {
      const firstToken = tokenizeSearchText(searchTerm)[0];
      if (firstToken !== undefined) {
        constraints.push(where('searchPrefixes', 'array-contains', firstToken.slice(0, 30)));
      }
    }
    constraints.push(orderBy('purchasedAt', 'desc'), orderBy(documentId(), 'desc'));
    if (position !== undefined) {
      constraints.push(startAfter(timestampFromPosition(position), position.documentId));
    }
    constraints.push(limit(pageSize + 1));
    return query(
      collection(this.firestore, firestorePaths.priceRecords(listId)).withConverter(
        priceRecordConverter,
      ),
      ...constraints,
    );
  }

  private async readAuthorizedLists<TDocument extends DocumentData, TValue>(
    listIds: readonly string[],
    buildQuery: (listId: string) => Query<TDocument>,
    convert: (snapshot: QuerySnapshot<TDocument>) => readonly TValue[],
    sourceLimit: number,
  ): Promise<readonly PageSource<TValue>[]> {
    const settled = await Promise.allSettled(
      listIds.map(async (listId) => {
        const snapshot = await getDocs(buildQuery(listId));
        return {
          listId,
          values: convert(snapshot),
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
          exhausted: snapshot.docs.length < sourceLimit,
        } satisfies PageSource<TValue>;
      }),
    );
    const result: PageSource<TValue>[] = [];
    for (const entry of settled) {
      if (entry.status === 'fulfilled') result.push(entry.value);
      else if (!isPermissionDenied(entry.reason)) throw entry.reason;
      // A revoked membership can race a cursor created on the previous page.
      // Firestore Rules remain authoritative, so that list is simply omitted.
    }
    return result;
  }

  private async readAuthorizedPriceLists(
    listIds: readonly string[],
    pageSize: number,
    positions: Readonly<Record<string, HistoryCursorPosition>>,
    searchTerm: string,
    productKey: string | undefined,
  ): Promise<readonly PageSource<PriceRecord>[]> {
    const settled = await Promise.allSettled(
      listIds.map((listId) =>
        this.readPriceSource(listId, pageSize, positions[listId], searchTerm, productKey),
      ),
    );
    const result: PageSource<PriceRecord>[] = [];
    for (const entry of settled) {
      if (entry.status === 'fulfilled') result.push(entry.value);
      else if (!isPermissionDenied(entry.reason)) throw entry.reason;
    }
    return result;
  }

  private async readPriceSource(
    listId: string,
    pageSize: number,
    initialPosition: HistoryCursorPosition | undefined,
    searchTerm: string,
    productKey: string | undefined,
  ): Promise<PageSource<PriceRecord>> {
    const sourceLimit = pageSize + 1;
    let position = initialPosition;
    let exhausted = false;
    let fromCache = false;
    let hasPendingWrites = false;
    const values: PriceRecord[] = [];

    while (!exhausted && values.length < sourceLimit) {
      const snapshot = await getDocs(
        this.priceQuery(listId, pageSize, position, searchTerm, productKey),
      );
      fromCache ||= snapshot.metadata.fromCache;
      hasPendingWrites ||= snapshot.metadata.hasPendingWrites;
      exhausted = snapshot.docs.length < sourceLimit;

      for (const document of snapshot.docs) {
        const record = document.data();
        if (searchTerm.length === 0 || matchesPriceRecordSearch(record, searchTerm)) {
          values.push(record);
          if (values.length === sourceLimit) break;
        }
      }

      const lastScanned = snapshot.docs.at(-1)?.data();
      if (lastScanned === undefined || values.length === sourceLimit) break;
      position = positionFromDocument(lastScanned);
    }

    return { listId, values, fromCache, hasPendingWrites, exhausted };
  }

  private mergeCrossListPage<T extends MergeableHistoryDocument>(
    sources: readonly PageSource<T>[],
    pageSize: number,
    queryKey: string,
    accessibleListIds: readonly string[],
    previousPositions: Readonly<Record<string, HistoryCursorPosition>>,
  ): { readonly values: readonly T[]; readonly nextCursor: HistoryPageCursor | null } {
    const candidates = sources.flatMap((source) => source.values).sort(compareHistoryDocuments);
    const values = candidates.slice(0, pageSize);
    if (candidates.length <= pageSize) return { values, nextCursor: null };

    const positionsByListId: Record<string, HistoryCursorPosition> = { ...previousPositions };
    for (const value of values) positionsByListId[value.listId] = positionFromDocument(value);
    const emitted = new Set(values.map((value) => `${value.listId}:${value.id}`));
    const nextAccessibleListIds = accessibleListIds.filter((listId) => {
      const source = sources.find((candidate) => candidate.listId === listId);
      if (source === undefined) return false;
      if (!source.exhausted) return true;
      return source.values.some((value) => !emitted.has(`${value.listId}:${value.id}`));
    });
    const nextPositions = Object.fromEntries(
      Object.entries(positionsByListId).filter(([listId]) =>
        nextAccessibleListIds.includes(listId),
      ),
    );
    return {
      values,
      nextCursor: {
        queryKey,
        accessibleListIds: nextAccessibleListIds,
        positionsByListId: nextPositions,
      },
    };
  }
}
