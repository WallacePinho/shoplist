import {
  collection,
  collectionGroup,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  Timestamp,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Firestore,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type Transaction,
  type Unsubscribe,
} from 'firebase/firestore';

import type {
  AccountDeletionEligibility,
  AccountDeletionEligibilityPort,
} from '@/features/profile/services/AccountDeletionEligibility';
import {
  createDuplicationRequestHash,
  prepareDuplicatedListMetadata,
  type DuplicatedListItemDraft,
  type ListSummary,
} from '@/features/lists/domain';
import type {
  ChangeListStatusCommand,
  CategoryReferenceMigrationProgress,
  CreateListCategoryCommand,
  CreateListCommand,
  CreateListFromTemplateCommand,
  DuplicateListCommand,
  DuplicationSource,
  ListCategoriesSnapshot,
  ListCollectionSnapshot,
  ListMutationCommand,
  ListRepository,
  PurgePhase,
  PurgeProgress,
  ReorderListCategoriesCommand,
  RepositoryObserver,
  RemovePersonalCategoryCommand,
  UpdateListCategoryCommand,
  UpdateListCommand,
  WatchAccessibleListsInput,
} from '@/features/lists/application';
import { getListTypeCapabilities, prepareSelectedDuplicatedItems } from '@/features/lists/domain';
import type { AppList, Category, ListMember, ListRole, ListTemplate } from '@/shared/types';
import { addCurrencyAmounts, buildSearchIndex, normalizeSearchText } from '@/shared/utils';
import { createListInputSchema, updateListInputSchema } from '@/shared/validation';
import { entityIdSchema, nameSchema } from '@/shared/validation/primitives';

import {
  appListConverter,
  categoryConverter,
  catalogItemConverter,
  invitationConverter,
  listDuplicationOperationConverter,
  listItemConverter,
  listMemberConverter,
  listTemplateConverter,
  type PersistedAppList,
  type PersistedListDuplicationOperation,
  type PersistedListMember,
} from '../converters';
import { firestorePaths } from './paths';

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 200;
const PURGE_PAGE_SIZE = 100;
const DUPLICATION_BATCH_SIZE = 450;
// Each copied membership consumes a target-specific deletion-lock lookup in
// Security Rules. Keep the transaction below Firestore's 20 document-access
// limit while retaining large pages for item documents.
const DUPLICATION_MEMBER_BATCH_SIZE = 10;
const TRASH_RETENTION_MILLISECONDS = 7 * 24 * 60 * 60 * 1_000;

export class FirestoreListAuthorizationError extends Error {
  readonly code = 'permission-denied';

  constructor(message = 'Você não tem permissão para administrar esta lista.') {
    super(message);
    this.name = 'FirestoreListAuthorizationError';
  }
}

export class FirestoreListNotFoundError extends Error {
  readonly code = 'not-found';

  constructor(message = 'A lista solicitada não foi encontrada.') {
    super(message);
    this.name = 'FirestoreListNotFoundError';
  }
}

export class FirestoreListConsistencyError extends Error {
  readonly code = 'failed-precondition';

  constructor(message: string) {
    super(message);
    this.name = 'FirestoreListConsistencyError';
  }
}

export interface PurchaseSessionPurgeEntry {
  readonly id: string;
  readonly status: unknown;
}

export interface PurchaseSessionPurgeOperations {
  readonly loadSessionPage: () => Promise<readonly PurchaseSessionPurgeEntry[]>;
  readonly deleteRecordPage: (sessionId: string) => Promise<number>;
  readonly deleteSessionPage: (sessionIds: readonly string[]) => Promise<void>;
}

/**
 * Deletes every nested record before its parent session. Re-fetching the first
 * server page after each batch makes a retry safe even when a previous attempt
 * stopped between record pages or immediately before deleting the session.
 */
export async function purgePurchaseSessionsPaginated(
  operations: PurchaseSessionPurgeOperations,
  onDeleted?: (phase: 'purchase_session_records' | 'purchase_sessions', count: number) => void,
): Promise<number> {
  let deleted = 0;
  while (true) {
    const sessions = await operations.loadSessionPage();
    if (sessions.length === 0) return deleted;
    if (sessions.some((session) => !['completed', 'cancelled'].includes(String(session.status)))) {
      throw new FirestoreListConsistencyError(
        'Existe uma sessão não finalizada que precisa ser cancelada antes do purge.',
      );
    }

    for (const session of sessions) {
      while (true) {
        const recordsDeleted = await operations.deleteRecordPage(session.id);
        if (recordsDeleted === 0) break;
        deleted += recordsDeleted;
        onDeleted?.('purchase_session_records', deleted);
      }
    }

    await operations.deleteSessionPage(sessions.map((session) => session.id));
    deleted += sessions.length;
    onDeleted?.('purchase_sessions', deleted);
  }
}

interface WatchedListState {
  readonly data: PersistedAppList | null;
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

function validatePageSize(value: number | undefined): number {
  const pageSize = value ?? DEFAULT_PAGE_SIZE;
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    throw new RangeError(`O tamanho da página deve estar entre 1 e ${MAX_PAGE_SIZE}.`);
  }
  return pageSize;
}

function readPurchaseSessionStatus(data: unknown): unknown {
  if (typeof data !== 'object' || data === null || !('status' in data)) return undefined;
  return data.status;
}

function listIdFromMembership(snapshot: QueryDocumentSnapshot<PersistedListMember>): string {
  const listDocument = snapshot.ref.parent.parent;
  if (listDocument === null || listDocument.parent.id !== firestorePaths.lists) {
    throw new FirestoreListConsistencyError('Membership encontrada fora de uma lista válida.');
  }
  return listDocument.id;
}

function toListSummary(list: PersistedAppList, role: ListRole): ListSummary {
  return {
    ...list,
    currentUserRole: role,
    itemCount: list.itemCount,
    completedItemCount: list.completedItemCount,
    estimatedTotalCents: list.estimatedTotalCents,
    paidTotalCents: list.paidTotalCents,
    duplicationState: list.duplicationState,
    duplicationSourceListId: list.duplicationSourceListId,
    duplicationExpectedItemCount: list.duplicationExpectedItemCount,
    duplicationItemsCopied: list.duplicationItemsCopied,
  };
}

function listDocumentData(command: CreateListCommand): DocumentData {
  const capabilities = getListTypeCapabilities(command.type);
  const searchIndex = buildSearchIndex(command.name);
  return {
    name: command.name,
    normalizedName: searchIndex.normalizedText,
    searchTokens: searchIndex.tokens,
    searchPrefixes: searchIndex.prefixes,
    description: command.description ?? null,
    type: command.type,
    categoryId: command.categoryId ?? null,
    categoryNameSnapshot: command.categoryNameSnapshot ?? null,
    ownerUid: command.actorUid,
    status: 'active',
    budgetCents: command.budgetCents ?? null,
    sortMode: command.sortMode ?? capabilities.defaultSortMode,
    completedItemsBehavior:
      command.completedItemsBehavior ?? capabilities.defaultCompletedItemsBehavior,
    activePurchaseSessionId: null,
    deletedAt: null,
    purgeAfter: null,
    purgeState: 'none',
    itemCount: 0,
    completedItemCount: 0,
    estimatedTotalCents: 0,
    paidTotalCents: 0,
    summaryMutationItemId: null,
    createdBy: command.actorUid,
    createdAt: serverTimestamp(),
    updatedBy: command.actorUid,
    updatedAt: serverTimestamp(),
  };
}

function ownerMemberDocumentData(actorUid: string): DocumentData {
  return {
    uid: actorUid,
    role: 'owner',
    joinedAt: serverTimestamp(),
    invitedBy: null,
    displayNameSnapshot: null,
    photoURLSnapshot: null,
  };
}

function duplicatedItemDocumentData(
  item: DuplicatedListItemDraft,
  listId: string,
  actorUid: string,
): DocumentData {
  const document: DocumentData = {
    listId,
    productKey: item.productKey,
    catalogSource: item.catalogSource ?? null,
    catalogItemId: item.catalogItemId ?? null,
    name: item.name,
    normalizedName: item.normalizedName,
    categoryId: item.categoryId ?? null,
    categoryNameSnapshot: item.categoryNameSnapshot ?? null,
    quantity: item.quantity ?? null,
    unit: item.unit ?? null,
    notes: item.notes ?? null,
    priority: item.priority ?? null,
    tags: item.tags === undefined ? [] : [...item.tags],
    estimatedUnitPriceCents: item.estimatedUnitPriceCents ?? null,
    estimatedTotalPriceCents: item.estimatedTotalPriceCents ?? null,
    paidUnitPriceCents: null,
    paidTotalPriceCents: null,
    storeOverrideId: null,
    storeNameSnapshot: null,
    targetPerson: item.targetPerson ?? null,
    links: item.links === undefined ? [] : item.links.map((link) => ({ ...link })),
    recurring: item.recurring ?? null,
    wishlistStatus: item.wishlistStatus ?? null,
    completed: false,
    completedAt: null,
    completedBy: null,
    deletedAt: null,
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedBy: actorUid,
    updatedAt: serverTimestamp(),
  };
  if (item.sortOrder !== undefined) document.sortOrder = item.sortOrder;
  return document;
}

function templateItemDocumentData(
  item: ListTemplate['items'][number],
  listId: string,
  itemId: string,
  actorUid: string,
  sortOrder: number,
): DocumentData {
  const searchIndex = buildSearchIndex(item.name);
  return {
    listId,
    productKey: `lineage:${itemId}`,
    catalogSource: null,
    catalogItemId: null,
    name: item.name,
    normalizedName: searchIndex.normalizedText,
    categoryId: item.categoryId ?? null,
    categoryNameSnapshot: item.categoryNameSnapshot ?? null,
    quantity: item.quantity ?? null,
    unit: item.unit ?? null,
    notes: null,
    priority: null,
    tags: [],
    estimatedUnitPriceCents: null,
    estimatedTotalPriceCents: null,
    paidUnitPriceCents: null,
    paidTotalPriceCents: null,
    storeOverrideId: null,
    storeNameSnapshot: null,
    targetPerson: null,
    links: [],
    recurring: item.recurring ?? null,
    wishlistStatus: null,
    completed: false,
    completedAt: null,
    completedBy: null,
    sortOrder,
    deletedAt: null,
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedBy: actorUid,
    updatedAt: serverTimestamp(),
  };
}

function copiedMemberDocumentData(member: ListMember, actorUid: string): DocumentData {
  return {
    uid: member.uid,
    role: member.role,
    joinedAt: serverTimestamp(),
    invitedBy: actorUid,
    displayNameSnapshot: member.displayNameSnapshot ?? null,
    photoURLSnapshot: member.photoURLSnapshot ?? null,
  };
}

export class FirestoreListRepository implements ListRepository, AccountDeletionEligibilityPort {
  constructor(
    private readonly firestore: Firestore,
    private readonly authenticatedUid: string,
  ) {
    entityIdSchema.parse(authenticatedUid);
  }

  watchAccessibleLists(
    input: WatchAccessibleListsInput,
    observer: RepositoryObserver<ListCollectionSnapshot>,
  ): Unsubscribe {
    this.assertActor(input.actorUid);
    return this.watchMembershipLists(input.actorUid, validatePageSize(input.pageSize), observer);
  }

  watchList(listId: string, observer: RepositoryObserver<ListSummary | null>): Unsubscribe {
    const parsedListId = entityIdSchema.parse(listId);
    const memberReference = this.memberReference(parsedListId, this.authenticatedUid);
    const listReference = this.listReference(parsedListId);
    let memberState:
      | { readonly role: ListRole | null; readonly fromCache: boolean; readonly pending: boolean }
      | undefined;
    let listState: WatchedListState | undefined;
    let listUnsubscribe: Unsubscribe | null = null;

    const emit = () => {
      if (memberState === undefined) return;
      if (memberState.role === null) {
        observer.next(null);
        return;
      }
      if (listState === undefined) return;
      observer.next(
        listState.data === null ? null : toListSummary(listState.data, memberState.role),
      );
    };

    const memberUnsubscribe = onSnapshot(
      memberReference,
      { includeMetadataChanges: true },
      (snapshot) => {
        memberState = {
          role: snapshot.exists() ? snapshot.data().role : null,
          fromCache: snapshot.metadata.fromCache,
          pending: snapshot.metadata.hasPendingWrites,
        };
        if (snapshot.exists() && listUnsubscribe === null) {
          listUnsubscribe = onSnapshot(
            listReference,
            { includeMetadataChanges: true },
            (listSnapshot) => {
              listState = {
                data: listSnapshot.exists() ? listSnapshot.data() : null,
                fromCache: listSnapshot.metadata.fromCache,
                hasPendingWrites: listSnapshot.metadata.hasPendingWrites,
              };
              emit();
            },
            (error) => observer.error(error),
          );
        } else if (!snapshot.exists() && listUnsubscribe !== null) {
          listUnsubscribe();
          listUnsubscribe = null;
          listState = undefined;
        }
        emit();
      },
      (error) => observer.error(error),
    );

    return () => {
      memberUnsubscribe();
      listUnsubscribe?.();
    };
  }

  watchTrash(actorUid: string, observer: RepositoryObserver<ListCollectionSnapshot>): Unsubscribe {
    this.assertActor(actorUid);
    return this.watchMembershipLists(actorUid, null, {
      next: (snapshot) => {
        observer.next({
          ...snapshot,
          lists: snapshot.lists.filter(
            (list) => list.ownerUid === actorUid && list.deletedAt != null,
          ),
        });
      },
      error: observer.error,
    });
  }

  watchListCategories(
    actorUid: string,
    observer: RepositoryObserver<ListCategoriesSnapshot>,
  ): Unsubscribe {
    this.assertActor(actorUid);
    const sourceQuery = query(
      collection(this.firestore, firestorePaths.categories(actorUid)).withConverter(
        categoryConverter,
      ),
      where('kind', '==', 'list'),
    );
    return onSnapshot(
      sourceQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        const categories = snapshot.docs
          .map((entry) => entry.data())
          .sort(
            (left, right) =>
              (left.sortOrder ?? Number.MAX_SAFE_INTEGER) -
                (right.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
              left.name.localeCompare(right.name, 'pt-BR', { sensitivity: 'base' }),
          );
        observer.next({
          categories,
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        });
      },
      (error) => observer.error(error),
    );
  }

  async createList(command: CreateListCommand): Promise<AppList> {
    const listReference = await this.createListAndOwner(command);
    return this.readCreatedList(listReference, 'A lista recém-criada não foi encontrada.');
  }

  async listTemplates(actorUid: string): Promise<readonly ListTemplate[]> {
    this.assertActor(actorUid);
    const snapshot = await getDocs(
      query(
        collection(this.firestore, firestorePaths.globalTemplates).withConverter(
          listTemplateConverter,
        ),
        orderBy('name', 'asc'),
      ),
    );
    return snapshot.docs.map((entry) => entry.data());
  }

  async createListFromTemplate(command: CreateListFromTemplateCommand): Promise<AppList> {
    this.assertActor(command.actorUid);
    const templateId = entityIdSchema.parse(command.templateId);
    const templateSnapshot = await getDoc(
      doc(this.firestore, firestorePaths.globalTemplates, templateId).withConverter(
        listTemplateConverter,
      ),
    );
    if (!templateSnapshot.exists()) {
      throw new FirestoreListNotFoundError('O template escolhido não foi encontrado.');
    }
    const template = templateSnapshot.data();
    if (template.listType !== command.type) {
      throw new FirestoreListConsistencyError(
        'O tipo da lista precisa corresponder ao tipo configurado no template.',
      );
    }

    const listReference = await this.createListAndOwner(command);
    try {
      if (template.items.length > 0) {
        const itemsBatch = writeBatch(this.firestore);
        template.items.forEach((item, index) => {
          const itemReference = doc(
            collection(this.firestore, firestorePaths.listItems(listReference.id)),
          );
          itemsBatch.set(
            itemReference,
            templateItemDocumentData(
              item,
              listReference.id,
              itemReference.id,
              command.actorUid,
              index,
            ),
          );
        });
        itemsBatch.update(listReference, {
          itemCount: template.items.length,
          updatedBy: command.actorUid,
          updatedAt: serverTimestamp(),
        });
        await itemsBatch.commit();
      }
    } catch (error: unknown) {
      await this.bestEffortRemoveIncompleteList(listReference.id, command.actorUid);
      throw error;
    }

    return this.readCreatedList(
      listReference,
      'A lista criada a partir do template não foi encontrada.',
    );
  }

  async updateList(command: UpdateListCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const changes = updateListInputSchema.parse(command.changes);
    if ((changes.categoryId === undefined) !== (changes.categoryNameSnapshot === undefined)) {
      throw new FirestoreListConsistencyError(
        'Categoria e snapshot da categoria devem ser alterados juntos.',
      );
    }

    await this.runOwnedListTransaction(
      command.listId,
      command.actorUid,
      (transaction, reference, list) => {
        this.assertNoActivePurchaseSession(list);
        const update: DocumentData = {
          updatedBy: command.actorUid,
          updatedAt: serverTimestamp(),
        };
        if (changes.name !== undefined) {
          const searchIndex = buildSearchIndex(changes.name);
          update.name = changes.name;
          update.normalizedName = searchIndex.normalizedText;
          update.searchTokens = searchIndex.tokens;
          update.searchPrefixes = searchIndex.prefixes;
        }
        if (changes.description !== undefined) update.description = changes.description;
        if (changes.categoryId !== undefined) update.categoryId = changes.categoryId;
        if (changes.categoryNameSnapshot !== undefined) {
          update.categoryNameSnapshot = changes.categoryNameSnapshot;
        }
        if (changes.budgetCents !== undefined) update.budgetCents = changes.budgetCents;
        if (changes.sortMode !== undefined) update.sortMode = changes.sortMode;
        if (changes.completedItemsBehavior !== undefined) {
          update.completedItemsBehavior = changes.completedItemsBehavior;
        }
        if (changes.status !== undefined) update.status = changes.status;
        transaction.update(reference, update);
      },
    );
  }

  async changeListStatus(command: ChangeListStatusCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.runOwnedListTransaction(
      command.listId,
      command.actorUid,
      (transaction, reference, list) => {
        this.assertNoActivePurchaseSession(list);
        transaction.update(reference, {
          status: command.status,
          updatedBy: command.actorUid,
          updatedAt: serverTimestamp(),
        });
      },
    );
  }

  async softDeleteList(command: ListMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.runOwnedListTransaction(
      command.listId,
      command.actorUid,
      (transaction, reference, list) => {
        this.assertNoActivePurchaseSession(list);
        if (list.deletedAt != null) return;
        transaction.update(reference, {
          deletedAt: serverTimestamp(),
          purgeAfter: Timestamp.fromMillis(Date.now() + TRASH_RETENTION_MILLISECONDS),
          purgeState: 'none',
          updatedBy: command.actorUid,
          updatedAt: serverTimestamp(),
        });
      },
    );
  }

  async prepareOwnedListForPurge(command: ListMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const listId = entityIdSchema.parse(command.listId);
    const actorUid = entityIdSchema.parse(command.actorUid);
    await runTransaction(this.firestore, async (transaction) => {
      const [list, member] = await Promise.all([
        transaction.get(this.listReference(listId)),
        transaction.get(this.memberReference(listId, actorUid)),
      ]);
      if (!list.exists()) throw new FirestoreListNotFoundError();
      if (!member.exists() || member.data().role !== 'owner' || list.data().ownerUid !== actorUid) {
        throw new FirestoreListAuthorizationError();
      }

      const sessionId = list.data().activePurchaseSessionId;
      let sessionReference: DocumentReference<DocumentData> | null = null;
      if (sessionId !== null) {
        sessionReference = doc(this.firestore, firestorePaths.purchaseSession(listId, sessionId));
        const session = await transaction.get(sessionReference);
        if (!session.exists() || session.data().status !== 'active') {
          throw new FirestoreListConsistencyError('O ponteiro da sessão ativa está inconsistente.');
        }
      }

      if (sessionReference !== null) {
        transaction.update(sessionReference, {
          status: 'cancelled',
          finalizationState: 'none',
          finalizationCommitId: null,
          finalizationStartedAt: null,
          pendingItemsResolution: null,
          pendingListId: null,
          pendingListNameSnapshot: null,
          materializedItemCount: 0,
          completedBy: null,
          completedAt: null,
          cancelledBy: actorUid,
          cancelledAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      if (list.data().deletedAt === null || sessionId !== null) {
        transaction.update(this.listRawReference(listId), {
          ...(sessionId === null ? {} : { activePurchaseSessionId: null }),
          ...(list.data().deletedAt === null
            ? {
                deletedAt: serverTimestamp(),
                purgeAfter: Timestamp.fromMillis(Date.now() + TRASH_RETENTION_MILLISECONDS),
                purgeState: 'none',
              }
            : {}),
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        });
      }
    });
  }

  async restoreList(command: ListMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.runOwnedListTransaction(
      command.listId,
      command.actorUid,
      (transaction, reference, list) => {
        if (list.deletedAt == null) return;
        transaction.update(reference, {
          deletedAt: null,
          purgeAfter: null,
          purgeState: 'none',
          updatedBy: command.actorUid,
          updatedAt: serverTimestamp(),
        });
      },
    );
  }

  async purgeList(
    command: ListMutationCommand,
    onProgress?: (progress: PurgeProgress) => void,
  ): Promise<void> {
    this.assertActor(command.actorUid);
    await this.runOwnedListTransaction(
      command.listId,
      command.actorUid,
      (transaction, reference, list) => {
        if (list.deletedAt == null) {
          throw new FirestoreListConsistencyError(
            'A lista precisa estar na lixeira antes da exclusão permanente.',
          );
        }
        if (list.activePurchaseSessionId !== null) {
          throw new FirestoreListConsistencyError(
            'Cancele a sessão de compra ativa antes da exclusão permanente.',
          );
        }
        if (list.purgeState === 'ready' || list.purgeState === 'purging') return;
        transaction.update(reference, {
          purgeState: 'purging',
          updatedBy: command.actorUid,
          updatedAt: serverTimestamp(),
        });
      },
    );

    let deletedDocuments = 0;
    deletedDocuments += await this.purgeItems(command, deletedDocuments, onProgress);
    deletedDocuments += await this.deletePurchaseSessions(
      command.listId,
      deletedDocuments,
      onProgress,
    );
    deletedDocuments += await this.deleteSubcollection(
      command.listId,
      'priceRecords',
      'price_records',
      deletedDocuments,
      onProgress,
    );
    deletedDocuments += await this.deleteSubcollection(
      command.listId,
      'activity',
      'activity',
      deletedDocuments,
      onProgress,
    );
    deletedDocuments += await this.deleteOutgoingInvitations(command, deletedDocuments, onProgress);
    deletedDocuments += await this.deleteNonOwnerMembers(command, deletedDocuments, onProgress);

    await this.runOwnedListTransaction(
      command.listId,
      command.actorUid,
      (transaction, reference, list) => {
        if (list.purgeState === 'ready') return;
        if (list.purgeState !== 'purging') {
          throw new FirestoreListConsistencyError(
            'O estado da exclusão permanente da lista está inconsistente.',
          );
        }
        transaction.update(reference, {
          purgeState: 'ready',
          updatedBy: command.actorUid,
          updatedAt: serverTimestamp(),
        });
      },
    );

    const readyList = await getDocFromServer(this.listReference(command.listId));
    if (!readyList.exists()) throw new FirestoreListNotFoundError();
    const duplicationOperationReference = this.listDuplicationOperationRawReference(
      command.actorUid,
      command.listId,
    );
    const duplicationOperation = await getDocFromServer(
      duplicationOperationReference.withConverter(listDuplicationOperationConverter),
    );
    const removesDuplicationOperation =
      duplicationOperation.exists() &&
      duplicationOperation.data().ownerUid === command.actorUid &&
      duplicationOperation.data().targetListId === command.listId;
    const finalBatch = writeBatch(this.firestore);
    finalBatch.delete(this.memberRawReference(command.listId, command.actorUid));
    finalBatch.delete(this.listRawReference(command.listId));
    if (removesDuplicationOperation) {
      finalBatch.delete(duplicationOperationReference);
    }
    await finalBatch.commit();
    onProgress?.({
      phase: 'list',
      deletedDocuments: deletedDocuments + (removesDuplicationOperation ? 3 : 2),
      completed: true,
    });
  }

  async createListCategory(command: CreateListCategoryCommand): Promise<Category> {
    this.assertActor(command.actorUid);
    const name = nameSchema.parse(command.name);
    const existing = await getDocs(
      query(
        collection(this.firestore, firestorePaths.categories(command.actorUid)).withConverter(
          categoryConverter,
        ),
        where('kind', '==', 'list'),
      ),
    );
    const sortOrder =
      existing.docs.reduce((maximum, entry) => Math.max(maximum, entry.data().sortOrder ?? 0), 0) +
      1;
    const reference = doc(collection(this.firestore, firestorePaths.categories(command.actorUid)));
    await writeBatch(this.firestore)
      .set(reference, {
        source: 'personal',
        ownerUid: command.actorUid,
        kind: 'list',
        name,
        normalizedName: normalizeSearchText(name),
        sortOrder,
        archived: false,
        deletedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      .commit();
    const created = await getDoc(reference.withConverter(categoryConverter));
    if (!created.exists())
      throw new FirestoreListNotFoundError('A categoria criada não foi encontrada.');
    return created.data();
  }

  async updateListCategory(command: UpdateListCategoryCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const reference = doc(
      this.firestore,
      firestorePaths.categories(command.actorUid),
      entityIdSchema.parse(command.categoryId),
    );
    const current = await getDoc(reference.withConverter(categoryConverter));
    if (!current.exists() || current.data().kind !== 'list') {
      throw new FirestoreListNotFoundError('A categoria de lista não foi encontrada.');
    }
    const name = nameSchema.parse(command.name);
    const update: DocumentData = {
      name,
      normalizedName: normalizeSearchText(name),
      updatedAt: serverTimestamp(),
    };
    if (command.archived !== undefined) update.archived = command.archived;
    if (command.sortOrder !== undefined) update.sortOrder = command.sortOrder;
    const batch = writeBatch(this.firestore);
    batch.update(reference, update);
    await batch.commit();
  }

  async reorderListCategories(command: ReorderListCategoriesCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const categoryIds = [
      ...new Set(command.orderedCategoryIds.map((id) => entityIdSchema.parse(id))),
    ];
    if (categoryIds.length !== command.orderedCategoryIds.length) {
      throw new FirestoreListConsistencyError('A ordem contém categorias repetidas.');
    }
    if (categoryIds.length > DUPLICATION_BATCH_SIZE) {
      throw new FirestoreListConsistencyError('Há categorias demais para uma reordenação atômica.');
    }

    const existing = await getDocs(
      query(
        collection(this.firestore, firestorePaths.categories(command.actorUid)).withConverter(
          categoryConverter,
        ),
        where('kind', '==', 'list'),
      ),
    );
    const existingIds = new Set(existing.docs.map((entry) => entry.id));
    if (categoryIds.some((id) => !existingIds.has(id))) {
      throw new FirestoreListNotFoundError('A ordem contém uma categoria inexistente.');
    }

    const batch = writeBatch(this.firestore);
    categoryIds.forEach((categoryId, index) => {
      batch.update(doc(this.firestore, firestorePaths.categories(command.actorUid), categoryId), {
        sortOrder: index,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }

  async removePersonalCategory(
    command: RemovePersonalCategoryCommand,
    onProgress?: (progress: CategoryReferenceMigrationProgress) => void,
  ): Promise<void> {
    this.assertActor(command.actorUid);
    const categoryId = entityIdSchema.parse(command.categoryId);
    const sourceReference = this.categoryReference(command.actorUid, categoryId);
    const sourceSnapshot = await getDocFromServer(sourceReference);
    if (!sourceSnapshot.exists()) {
      throw new FirestoreListNotFoundError('A categoria que seria removida não foi encontrada.');
    }
    const source = sourceSnapshot.data();
    if (source.source !== 'personal' || source.ownerUid !== command.actorUid) {
      throw new FirestoreListAuthorizationError('Somente categorias pessoais podem ser removidas.');
    }
    if (source.deletedAt != null) {
      onProgress?.({ phase: 'category', migratedReferences: 0, completed: true });
      return;
    }

    const replacement = await this.resolveReplacementCategory(
      command.actorUid,
      source,
      command.replacementCategoryId,
    );

    if (!source.archived) {
      const archiveBatch = writeBatch(this.firestore);
      archiveBatch.update(sourceReference, {
        archived: true,
        updatedAt: serverTimestamp(),
      });
      await archiveBatch.commit();
    }

    let migratedReferences = 0;
    if (source.kind === 'list') {
      migratedReferences += await this.migrateListCategoryReferences(
        command.actorUid,
        source.id,
        replacement,
        migratedReferences,
        onProgress,
      );
    } else {
      migratedReferences += await this.migratePersonalCatalogCategoryReferences(
        command.actorUid,
        source.id,
        replacement,
        migratedReferences,
        onProgress,
      );
      migratedReferences += await this.migrateListItemCategoryReferences(
        command.actorUid,
        source.id,
        replacement,
        migratedReferences,
        onProgress,
      );
    }

    const removalBatch = writeBatch(this.firestore);
    removalBatch.update(sourceReference, {
      archived: true,
      deletedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await removalBatch.commit();
    onProgress?.({ phase: 'category', migratedReferences, completed: true });
  }

  async loadDuplicationSource(listId: string, actorUid: string): Promise<DuplicationSource> {
    this.assertActor(actorUid);
    const parsedListId = entityIdSchema.parse(listId);
    const member = await getDoc(this.memberReference(parsedListId, actorUid));
    if (!member.exists())
      throw new FirestoreListAuthorizationError('Você não possui acesso à lista de origem.');

    const [list, items, members] = await Promise.all([
      getDoc(this.listReference(parsedListId)),
      getDocs(
        query(
          collection(this.firestore, firestorePaths.listItems(parsedListId)).withConverter(
            listItemConverter,
          ),
          where('deletedAt', '==', null),
          orderBy(documentId()),
        ),
      ),
      getDocs(
        query(
          collection(this.firestore, firestorePaths.listMembers(parsedListId)).withConverter(
            listMemberConverter,
          ),
          orderBy(documentId()),
        ),
      ),
    ]);
    if (!list.exists()) throw new FirestoreListNotFoundError();
    return {
      list: toListSummary(list.data(), member.data().role),
      items: items.docs.map((entry) => entry.data()),
      members: members.docs.map((entry) => entry.data()),
    };
  }

  async duplicateList(command: DuplicateListCommand): Promise<AppList> {
    this.assertActor(command.actorUid);
    const operationId = entityIdSchema.parse(command.operationId);
    const sourceListId = entityIdSchema.parse(command.sourceListId);
    const selectedIds = [...new Set(command.selectedItemIds.map((id) => entityIdSchema.parse(id)))];
    const newName = nameSchema.parse(command.newName);
    const requestHash = await createDuplicationRequestHash({
      actorUid: command.actorUid,
      sourceListId,
      newName,
      selectedItemIds: selectedIds,
      copyMembers: command.copyMembers,
    });
    const listReference = this.listRawReference(operationId);
    const typedListReference = listReference.withConverter(appListConverter);
    const operationReference = this.listDuplicationOperationRawReference(
      command.actorUid,
      operationId,
    );
    const typedOperationReference = operationReference.withConverter(
      listDuplicationOperationConverter,
    );
    const identity = {
      actorUid: command.actorUid,
      operationId,
      requestHash,
      sourceListId,
    } as const;

    const recordedOperation = await getDoc(typedOperationReference);
    if (recordedOperation.exists()) {
      this.assertDuplicationOperationIdentity(recordedOperation.data(), identity);
      if (recordedOperation.data().state !== 'initializing') {
        const recordedTarget = await getDoc(typedListReference);
        if (!recordedTarget.exists()) {
          throw new FirestoreListConsistencyError(
            'O registro da duplicação existe, mas a lista de destino não foi encontrada.',
          );
        }
        if (recordedOperation.data().state === 'ready') {
          this.assertCompletedDuplicationTarget(recordedTarget.data(), identity);
          return recordedTarget.data();
        }
        this.assertDuplicationIdentity(recordedTarget.data(), identity);
      }
    }

    const source = await this.loadDuplicationSource(sourceListId, command.actorUid);
    if (source.list.duplicationState === 'copying') {
      throw new FirestoreListConsistencyError(
        'Conclua ou remova a cópia em andamento antes de duplicá-la.',
      );
    }
    const liveIds = new Set(source.items.map((item) => item.id));
    if (selectedIds.some((id) => !liveIds.has(id))) {
      throw new FirestoreListConsistencyError(
        'Um item selecionado não está mais disponível para duplicação.',
      );
    }

    const metadata = prepareDuplicatedListMetadata(source.list, newName, command.actorUid);
    const items = prepareSelectedDuplicatedItems(source.items, selectedIds);
    const members = command.copyMembers
      ? source.members.filter(
          (member) => member.uid !== command.actorUid && member.role !== 'owner',
        )
      : [];
    const estimatedTotals = [0];
    for (const item of items) {
      estimatedTotals.push(
        addCurrencyAmounts([estimatedTotals.at(-1) ?? 0, item.estimatedTotalPriceCents ?? 0]),
      );
    }
    const expectation = {
      ...identity,
      expectedItemCount: items.length,
      expectedMemberCount: members.length,
    } as const;

    const claimedState = await runTransaction(this.firestore, async (transaction) => {
      const currentOperation = await transaction.get(typedOperationReference);
      if (currentOperation.exists()) {
        this.assertDuplicationOperationIdentity(currentOperation.data(), expectation);
        return currentOperation.data().state;
      }
      transaction.set(operationReference, {
        ownerUid: command.actorUid,
        targetListId: operationId,
        sourceListId,
        requestHash,
        state: 'initializing',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return 'initializing' as const;
    });

    if (claimedState === 'initializing') {
      await runTransaction(this.firestore, async (transaction) => {
        const currentOperation = await transaction.get(typedOperationReference);
        const currentTarget = await transaction.get(typedListReference);
        if (!currentOperation.exists()) throw new FirestoreListNotFoundError();
        this.assertDuplicationOperationIdentity(currentOperation.data(), expectation);
        if (currentOperation.data().state !== 'initializing') return;
        if (currentTarget.exists()) {
          this.assertDuplicationPlan(currentTarget.data(), expectation);
          return;
        }
        transaction.set(listReference, {
          ...metadata,
          searchTokens: [...metadata.searchTokens],
          searchPrefixes: [...metadata.searchPrefixes],
          description: metadata.description ?? null,
          categoryId: metadata.categoryId ?? null,
          categoryNameSnapshot: metadata.categoryNameSnapshot ?? null,
          budgetCents: metadata.budgetCents ?? null,
          completedItemsBehavior:
            metadata.completedItemsBehavior ??
            getListTypeCapabilities(metadata.type).defaultCompletedItemsBehavior,
          purgeAfter: null,
          purgeState: 'none',
          itemCount: 0,
          completedItemCount: 0,
          estimatedTotalCents: 0,
          paidTotalCents: 0,
          summaryMutationItemId: null,
          duplicationOperationId: operationId,
          duplicationRequestHash: requestHash,
          duplicationSourceListId: sourceListId,
          duplicationState: 'copying',
          duplicationExpectedItemCount: items.length,
          duplicationItemsCopied: 0,
          duplicationExpectedMemberCount: members.length,
          duplicationMembersCopied: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

      await runTransaction(this.firestore, async (transaction) => {
        const currentOperation = await transaction.get(typedOperationReference);
        const ownerReference = this.memberReference(operationId, command.actorUid);
        const currentOwner = await transaction.get(ownerReference);
        if (!currentOperation.exists()) throw new FirestoreListNotFoundError();
        this.assertDuplicationOperationIdentity(currentOperation.data(), expectation);
        if (currentOwner.exists()) {
          if (currentOwner.data().role !== 'owner') {
            throw new FirestoreListConsistencyError(
              'O membership inicial da cópia não pertence ao owner.',
            );
          }
          return;
        }
        if (currentOperation.data().state !== 'initializing') {
          throw new FirestoreListConsistencyError(
            'A cópia avançou sem criar o membership do owner.',
          );
        }
        transaction.set(
          this.memberRawReference(operationId, command.actorUid),
          ownerMemberDocumentData(command.actorUid),
        );
      });
    }

    const materializationState = await runTransaction(this.firestore, async (transaction) => {
      const currentOperation = await transaction.get(typedOperationReference);
      if (!currentOperation.exists()) throw new FirestoreListNotFoundError();
      this.assertDuplicationOperationIdentity(currentOperation.data(), expectation);
      if (currentOperation.data().state !== 'initializing') {
        return currentOperation.data().state;
      }
      transaction.update(operationReference, {
        state: 'copying',
        updatedAt: serverTimestamp(),
      });
      return 'copying' as const;
    });

    const createdOrResumed = await getDoc(typedListReference);
    if (!createdOrResumed.exists()) {
      throw new FirestoreListConsistencyError(
        'A lista de destino da duplicação não foi criada corretamente.',
      );
    }
    if (materializationState === 'ready') {
      this.assertCompletedDuplicationTarget(createdOrResumed.data(), expectation);
      return createdOrResumed.data();
    }
    this.assertDuplicationPlan(createdOrResumed.data(), expectation);

    let itemsComplete = false;
    while (!itemsComplete) {
      itemsComplete = await runTransaction(this.firestore, async (transaction) => {
        const currentOperation = await transaction.get(typedOperationReference);
        const current = await transaction.get(typedListReference);
        if (!currentOperation.exists() || !current.exists()) {
          throw new FirestoreListNotFoundError();
        }
        const list = current.data();
        this.assertDuplicationOperationIdentity(currentOperation.data(), expectation);
        if (currentOperation.data().state === 'ready') {
          this.assertCompletedDuplicationTarget(list, expectation);
          return true;
        }
        if (currentOperation.data().state !== 'copying') {
          throw new FirestoreListConsistencyError(
            'O registro da duplicação não permite copiar os itens.',
          );
        }
        this.assertDuplicationPlan(list, expectation);
        const offset = list.duplicationItemsCopied ?? 0;
        if (offset >= items.length) return true;
        const page = items.slice(offset, offset + DUPLICATION_BATCH_SIZE);
        for (const item of page) {
          transaction.set(
            doc(this.firestore, firestorePaths.listItems(operationId), item.sourceItemId),
            duplicatedItemDocumentData(item, operationId, command.actorUid),
          );
        }
        const nextOffset = offset + page.length;
        transaction.update(listReference, {
          duplicationItemsCopied: nextOffset,
          itemCount: nextOffset,
          estimatedTotalCents: estimatedTotals[nextOffset] ?? 0,
          updatedBy: command.actorUid,
          updatedAt: serverTimestamp(),
        });
        return nextOffset >= items.length;
      });
    }

    let membersComplete = false;
    while (!membersComplete) {
      membersComplete = await runTransaction(this.firestore, async (transaction) => {
        const currentOperation = await transaction.get(typedOperationReference);
        const current = await transaction.get(typedListReference);
        if (!currentOperation.exists() || !current.exists()) {
          throw new FirestoreListNotFoundError();
        }
        const list = current.data();
        this.assertDuplicationOperationIdentity(currentOperation.data(), expectation);
        if (currentOperation.data().state === 'ready') {
          this.assertCompletedDuplicationTarget(list, expectation);
          return true;
        }
        if (currentOperation.data().state !== 'copying') {
          throw new FirestoreListConsistencyError(
            'O registro da duplicação não permite copiar os participantes.',
          );
        }
        this.assertDuplicationPlan(list, expectation);
        if (list.duplicationItemsCopied !== items.length) {
          throw new FirestoreListConsistencyError(
            'Os itens da cópia precisam terminar antes dos participantes.',
          );
        }
        const offset = list.duplicationMembersCopied ?? 0;
        if (offset >= members.length) return true;
        const page = members.slice(offset, offset + DUPLICATION_MEMBER_BATCH_SIZE);
        for (const member of page) {
          transaction.set(
            this.memberRawReference(operationId, member.uid),
            copiedMemberDocumentData(member, command.actorUid),
          );
        }
        const nextOffset = offset + page.length;
        transaction.update(listReference, {
          duplicationMembersCopied: nextOffset,
          updatedBy: command.actorUid,
          updatedAt: serverTimestamp(),
        });
        return nextOffset >= members.length;
      });
    }

    await runTransaction(this.firestore, async (transaction) => {
      const currentOperation = await transaction.get(typedOperationReference);
      const current = await transaction.get(typedListReference);
      if (!currentOperation.exists() || !current.exists()) {
        throw new FirestoreListNotFoundError();
      }
      const list = current.data();
      this.assertDuplicationOperationIdentity(currentOperation.data(), expectation);
      if (currentOperation.data().state === 'ready') {
        this.assertCompletedDuplicationTarget(list, expectation);
        return;
      }
      this.assertDuplicationPlan(list, expectation);
      if (currentOperation.data().state !== 'copying') {
        throw new FirestoreListConsistencyError(
          'O registro da duplicação não permite continuar a materialização.',
        );
      }
      if (
        list.duplicationItemsCopied !== items.length ||
        list.duplicationMembersCopied !== members.length
      ) {
        throw new FirestoreListConsistencyError('A cópia ainda possui conteúdo pendente.');
      }
      transaction.update(listReference, {
        duplicationOperationId: deleteField(),
        duplicationRequestHash: deleteField(),
        duplicationSourceListId: deleteField(),
        duplicationState: deleteField(),
        duplicationExpectedItemCount: deleteField(),
        duplicationItemsCopied: deleteField(),
        duplicationExpectedMemberCount: deleteField(),
        duplicationMembersCopied: deleteField(),
        itemCount: items.length,
        completedItemCount: 0,
        estimatedTotalCents: estimatedTotals.at(-1) ?? 0,
        paidTotalCents: 0,
        summaryMutationItemId: null,
        updatedBy: command.actorUid,
        updatedAt: serverTimestamp(),
      });
      transaction.update(operationReference, {
        state: 'ready',
        updatedAt: serverTimestamp(),
      });
    });

    const duplicated = await getDoc(typedListReference);
    if (!duplicated.exists())
      throw new FirestoreListNotFoundError('A lista duplicada não foi encontrada.');
    return duplicated.data();
  }

  async check(uid: string): Promise<AccountDeletionEligibility> {
    this.assertActor(uid);
    const memberships = await getDocsFromServer(
      query(
        collectionGroup(this.firestore, 'members').withConverter(listMemberConverter),
        where('uid', '==', uid),
      ),
    );
    let ownedSharedLists = 0;
    for (const membership of memberships.docs) {
      if (membership.data().role !== 'owner') continue;
      const listId = listIdFromMembership(membership);
      const [list, members] = await Promise.all([
        getDocFromServer(this.listReference(listId)),
        getDocsFromServer(
          query(
            collection(this.firestore, firestorePaths.listMembers(listId)).withConverter(
              listMemberConverter,
            ),
            limit(2),
          ),
        ),
      ]);
      if (list.exists() && list.data().ownerUid === uid && members.size > 1) {
        ownedSharedLists += 1;
      }
    }
    return ownedSharedLists === 0
      ? { eligible: true, blockers: [] }
      : {
          eligible: false,
          blockers: [{ code: 'owned_shared_lists', count: ownedSharedLists }],
        };
  }

  private async createListAndOwner(
    command: CreateListCommand,
  ): Promise<DocumentReference<DocumentData>> {
    this.assertActor(command.actorUid);
    const parsed = createListInputSchema.parse(command);
    const listReference = doc(collection(this.firestore, firestorePaths.lists));
    const ownerReference = this.memberRawReference(listReference.id, command.actorUid);
    const batch = writeBatch(this.firestore);
    batch.set(listReference, listDocumentData({ ...parsed, actorUid: command.actorUid }));
    batch.set(ownerReference, ownerMemberDocumentData(command.actorUid));
    await batch.commit();
    return listReference;
  }

  private async readCreatedList(
    reference: DocumentReference<DocumentData>,
    notFoundMessage: string,
  ): Promise<AppList> {
    const created = await getDoc(reference.withConverter(appListConverter));
    if (!created.exists()) throw new FirestoreListNotFoundError(notFoundMessage);
    return created.data();
  }

  private assertActor(actorUid: string): void {
    if (entityIdSchema.parse(actorUid) !== this.authenticatedUid) {
      throw new FirestoreListAuthorizationError(
        'A identidade da operação não corresponde à sessão autenticada.',
      );
    }
  }

  private assertDuplicationIdentity(
    list: PersistedAppList,
    expectation: {
      readonly actorUid: string;
      readonly operationId: string;
      readonly requestHash: string;
      readonly sourceListId: string;
    },
  ): void {
    if (
      list.ownerUid !== expectation.actorUid ||
      list.duplicationOperationId !== expectation.operationId ||
      list.duplicationRequestHash !== expectation.requestHash ||
      list.duplicationSourceListId !== expectation.sourceListId ||
      list.duplicationState === undefined
    ) {
      throw new FirestoreListConsistencyError(
        'A chave desta duplicação já pertence a outra operação.',
      );
    }
    if (list.deletedAt !== null) {
      throw new FirestoreListConsistencyError(
        'A cópia em andamento foi removida. Restaure-a antes de tentar novamente.',
      );
    }
  }

  private assertDuplicationOperationIdentity(
    operation: PersistedListDuplicationOperation,
    expectation: {
      readonly actorUid: string;
      readonly operationId: string;
      readonly requestHash: string;
      readonly sourceListId: string;
    },
  ): void {
    if (
      operation.id !== expectation.operationId ||
      operation.ownerUid !== expectation.actorUid ||
      operation.targetListId !== expectation.operationId ||
      operation.sourceListId !== expectation.sourceListId ||
      operation.requestHash !== expectation.requestHash
    ) {
      throw new FirestoreListConsistencyError(
        'A chave desta duplicação já pertence a outra operação.',
      );
    }
  }

  private assertCompletedDuplicationTarget(
    list: PersistedAppList,
    expectation: {
      readonly actorUid: string;
      readonly operationId: string;
    },
  ): void {
    if (
      list.id !== expectation.operationId ||
      list.ownerUid !== expectation.actorUid ||
      list.deletedAt !== null ||
      list.duplicationState !== undefined
    ) {
      throw new FirestoreListConsistencyError(
        'O registro e a lista concluída da duplicação possuem estados divergentes.',
      );
    }
  }

  private assertDuplicationPlan(
    list: PersistedAppList,
    expectation: {
      readonly actorUid: string;
      readonly operationId: string;
      readonly requestHash: string;
      readonly sourceListId: string;
      readonly expectedItemCount: number;
      readonly expectedMemberCount: number;
    },
  ): void {
    this.assertDuplicationIdentity(list, expectation);
    if (
      list.duplicationExpectedItemCount !== expectation.expectedItemCount ||
      list.duplicationExpectedMemberCount !== expectation.expectedMemberCount
    ) {
      throw new FirestoreListConsistencyError(
        'A origem da cópia mudou durante a operação; revise a seleção e inicie outra cópia.',
      );
    }
    if (
      list.duplicationState === 'copying' &&
      ((list.itemCount ?? 0) !== list.duplicationItemsCopied ||
        (list.completedItemCount ?? 0) !== 0 ||
        (list.paidTotalCents ?? 0) !== 0)
    ) {
      throw new FirestoreListConsistencyError(
        'O progresso persistido da cópia está inconsistente.',
      );
    }
  }

  private listRawReference(listId: string): DocumentReference<DocumentData> {
    return doc(this.firestore, firestorePaths.list(entityIdSchema.parse(listId)));
  }

  private listDuplicationOperationRawReference(
    actorUid: string,
    operationId: string,
  ): DocumentReference<DocumentData> {
    return doc(
      this.firestore,
      firestorePaths.listDuplications(entityIdSchema.parse(actorUid)),
      entityIdSchema.parse(operationId),
    );
  }

  private listReference(listId: string) {
    return this.listRawReference(listId).withConverter(appListConverter);
  }

  private memberRawReference(listId: string, uid: string): DocumentReference<DocumentData> {
    return doc(this.firestore, firestorePaths.listMembers(listId), entityIdSchema.parse(uid));
  }

  private memberReference(listId: string, uid: string) {
    return this.memberRawReference(listId, uid).withConverter(listMemberConverter);
  }

  private categoryReference(actorUid: string, categoryId: string) {
    return doc(
      this.firestore,
      firestorePaths.categories(entityIdSchema.parse(actorUid)),
      entityIdSchema.parse(categoryId),
    ).withConverter(categoryConverter);
  }

  private async resolveReplacementCategory(
    actorUid: string,
    source: Category,
    replacementCategoryId: string | null,
  ): Promise<Category | null> {
    if (replacementCategoryId === null) return null;
    const replacementId = entityIdSchema.parse(replacementCategoryId);
    if (replacementId === source.id) {
      throw new FirestoreListConsistencyError(
        'A categoria de destino deve ser diferente da categoria removida.',
      );
    }
    const snapshot = await getDocFromServer(this.categoryReference(actorUid, replacementId));
    if (!snapshot.exists()) {
      throw new FirestoreListNotFoundError('A categoria de destino não foi encontrada.');
    }
    const replacement = snapshot.data();
    if (
      replacement.source !== 'personal' ||
      replacement.ownerUid !== actorUid ||
      replacement.kind !== source.kind ||
      replacement.archived ||
      replacement.deletedAt != null
    ) {
      throw new FirestoreListConsistencyError(
        'Escolha uma categoria pessoal ativa do mesmo tipo como destino.',
      );
    }
    return replacement;
  }

  private async migrateListCategoryReferences(
    actorUid: string,
    sourceCategoryId: string,
    replacement: Category | null,
    migratedBefore: number,
    onProgress?: (progress: CategoryReferenceMigrationProgress) => void,
  ): Promise<number> {
    let migrated = 0;
    let cursor: QueryDocumentSnapshot<PersistedListMember> | null = null;
    while (true) {
      const constraints: QueryConstraint[] = [
        where('uid', '==', actorUid),
        orderBy('joinedAt', 'desc'),
        limit(PURGE_PAGE_SIZE),
      ];
      if (cursor !== null) constraints.push(startAfter(cursor));
      const page = await getDocsFromServer(
        query(
          collectionGroup(this.firestore, 'members').withConverter(listMemberConverter),
          ...constraints,
        ),
      );
      if (page.empty) return migrated;

      const ownedMemberships = page.docs.filter((entry) => entry.data().role === 'owner');
      const lists = await Promise.all(
        ownedMemberships.map(async (membership) => ({
          membership,
          snapshot: await getDocFromServer(this.listReference(listIdFromMembership(membership))),
        })),
      );
      const updates = lists.filter(
        ({ snapshot }) =>
          snapshot.exists() &&
          snapshot.data().ownerUid === actorUid &&
          snapshot.data().categoryId === sourceCategoryId,
      );
      if (updates.length > 0) {
        const batch = writeBatch(this.firestore);
        for (const { membership } of updates) {
          batch.update(this.listRawReference(listIdFromMembership(membership)), {
            categoryId: replacement?.id ?? null,
            categoryNameSnapshot: replacement?.name ?? null,
            updatedBy: actorUid,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        migrated += updates.length;
        onProgress?.({
          phase: 'lists',
          migratedReferences: migratedBefore + migrated,
          completed: false,
        });
      }

      cursor = page.docs.at(-1) ?? null;
      if (page.size < PURGE_PAGE_SIZE) return migrated;
    }
  }

  private async migratePersonalCatalogCategoryReferences(
    actorUid: string,
    sourceCategoryId: string,
    replacement: Category | null,
    migratedBefore: number,
    onProgress?: (progress: CategoryReferenceMigrationProgress) => void,
  ): Promise<number> {
    let migrated = 0;
    while (true) {
      const page = await getDocsFromServer(
        query(
          collection(this.firestore, firestorePaths.personalCatalog(actorUid)).withConverter(
            catalogItemConverter,
          ),
          where('categoryId', '==', sourceCategoryId),
          limit(PURGE_PAGE_SIZE),
        ),
      );
      if (page.empty) return migrated;
      const batch = writeBatch(this.firestore);
      for (const entry of page.docs) {
        batch.update(entry.ref, {
          categoryId: replacement?.id ?? null,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      migrated += page.size;
      onProgress?.({
        phase: 'personal_catalog',
        migratedReferences: migratedBefore + migrated,
        completed: false,
      });
    }
  }

  private async migrateListItemCategoryReferences(
    actorUid: string,
    sourceCategoryId: string,
    replacement: Category | null,
    migratedBefore: number,
    onProgress?: (progress: CategoryReferenceMigrationProgress) => void,
  ): Promise<number> {
    let migrated = 0;
    let cursor: QueryDocumentSnapshot<PersistedListMember> | null = null;
    while (true) {
      const constraints: QueryConstraint[] = [
        where('uid', '==', actorUid),
        orderBy('joinedAt', 'desc'),
        limit(PURGE_PAGE_SIZE),
      ];
      if (cursor !== null) constraints.push(startAfter(cursor));
      const memberships = await getDocsFromServer(
        query(
          collectionGroup(this.firestore, 'members').withConverter(listMemberConverter),
          ...constraints,
        ),
      );
      if (memberships.empty) return migrated;

      for (const membership of memberships.docs) {
        if (membership.data().role === 'viewer') continue;
        migrated += await this.migrateCategoryItemsInList(
          actorUid,
          listIdFromMembership(membership),
          sourceCategoryId,
          replacement,
          migratedBefore + migrated,
          onProgress,
        );
      }

      cursor = memberships.docs.at(-1) ?? null;
      if (memberships.size < PURGE_PAGE_SIZE) return migrated;
    }
  }

  private async migrateCategoryItemsInList(
    actorUid: string,
    listId: string,
    sourceCategoryId: string,
    replacement: Category | null,
    migratedBefore: number,
    onProgress?: (progress: CategoryReferenceMigrationProgress) => void,
  ): Promise<number> {
    let migrated = 0;
    while (true) {
      const page = await getDocsFromServer(
        query(
          collection(this.firestore, firestorePaths.listItems(listId)).withConverter(
            listItemConverter,
          ),
          where('categoryId', '==', sourceCategoryId),
          limit(PURGE_PAGE_SIZE),
        ),
      );
      if (page.empty) return migrated;
      const batch = writeBatch(this.firestore);
      for (const entry of page.docs) {
        batch.update(entry.ref, {
          categoryId: replacement?.id ?? null,
          categoryNameSnapshot: replacement?.name ?? null,
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      migrated += page.size;
      onProgress?.({
        phase: 'items',
        migratedReferences: migratedBefore + migrated,
        completed: false,
      });
    }
  }

  private watchMembershipLists(
    actorUid: string,
    pageSize: number | null,
    observer: RepositoryObserver<ListCollectionSnapshot>,
  ): Unsubscribe {
    const constraints: QueryConstraint[] = [
      where('uid', '==', actorUid),
      orderBy('joinedAt', 'desc'),
    ];
    if (pageSize !== null) constraints.push(limit(pageSize + 1));
    const membershipsQuery = query(
      collectionGroup(this.firestore, 'members').withConverter(listMemberConverter),
      ...constraints,
    );
    const listUnsubscribes = new Map<string, Unsubscribe>();
    const listStates = new Map<string, WatchedListState>();
    let orderedMemberships: readonly { readonly listId: string; readonly role: ListRole }[] = [];
    let membershipsFromCache = false;
    let membershipsPending = false;
    let hasMore = false;

    const emit = () => {
      if (orderedMemberships.some(({ listId }) => !listStates.has(listId))) return;
      const lists = orderedMemberships.flatMap(({ listId, role }) => {
        const state = listStates.get(listId);
        return state?.data === null || state === undefined ? [] : [toListSummary(state.data, role)];
      });
      observer.next({
        lists,
        hasMore,
        fromCache:
          membershipsFromCache ||
          orderedMemberships.some(({ listId }) => listStates.get(listId)?.fromCache === true),
        hasPendingWrites:
          membershipsPending ||
          orderedMemberships.some(
            ({ listId }) => listStates.get(listId)?.hasPendingWrites === true,
          ),
      });
    };

    const membershipsUnsubscribe = onSnapshot(
      membershipsQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        membershipsFromCache = snapshot.metadata.fromCache;
        membershipsPending = snapshot.metadata.hasPendingWrites;
        hasMore = pageSize !== null && snapshot.size > pageSize;
        const visibleDocuments =
          pageSize === null ? snapshot.docs : snapshot.docs.slice(0, pageSize);
        orderedMemberships = visibleDocuments.map((membership) => ({
          listId: listIdFromMembership(membership),
          role: membership.data().role,
        }));
        const visibleIds = new Set(orderedMemberships.map(({ listId }) => listId));

        for (const [listId, unsubscribe] of listUnsubscribes) {
          if (visibleIds.has(listId)) continue;
          unsubscribe();
          listUnsubscribes.delete(listId);
          listStates.delete(listId);
        }
        for (const { listId } of orderedMemberships) {
          if (listUnsubscribes.has(listId)) continue;
          const unsubscribe = onSnapshot(
            this.listReference(listId),
            { includeMetadataChanges: true },
            (listSnapshot) => {
              listStates.set(listId, {
                data: listSnapshot.exists() ? listSnapshot.data() : null,
                fromCache: listSnapshot.metadata.fromCache,
                hasPendingWrites: listSnapshot.metadata.hasPendingWrites,
              });
              emit();
            },
            (error) => observer.error(error),
          );
          listUnsubscribes.set(listId, unsubscribe);
        }
        emit();
      },
      (error) => observer.error(error),
    );

    return () => {
      membershipsUnsubscribe();
      for (const unsubscribe of listUnsubscribes.values()) unsubscribe();
      listUnsubscribes.clear();
    };
  }

  private async runOwnedListTransaction(
    listId: string,
    actorUid: string,
    operation: (
      transaction: Transaction,
      reference: DocumentReference<DocumentData>,
      list: PersistedAppList,
    ) => void,
  ): Promise<void> {
    const parsedListId = entityIdSchema.parse(listId);
    await runTransaction(this.firestore, async (transaction) => {
      const [list, member] = await Promise.all([
        transaction.get(this.listReference(parsedListId)),
        transaction.get(this.memberReference(parsedListId, actorUid)),
      ]);
      if (!list.exists()) throw new FirestoreListNotFoundError();
      if (!member.exists() || member.data().role !== 'owner' || list.data().ownerUid !== actorUid) {
        throw new FirestoreListAuthorizationError();
      }
      operation(transaction, this.listRawReference(parsedListId), list.data());
    });
  }

  private assertNoActivePurchaseSession(list: PersistedAppList): void {
    if (list.activePurchaseSessionId !== null) {
      throw new FirestoreListConsistencyError(
        'Finalize ou cancele a compra em andamento antes de alterar o ciclo de vida da lista.',
      );
    }
  }

  private async purgeItems(
    command: ListMutationCommand,
    deletedBefore: number,
    onProgress?: (progress: PurgeProgress) => void,
  ): Promise<number> {
    let deleted = 0;
    while (true) {
      const page = await getDocsFromServer(
        query(
          collection(this.firestore, firestorePaths.listItems(command.listId)).withConverter(
            listItemConverter,
          ),
          limit(PURGE_PAGE_SIZE),
        ),
      );
      if (page.empty) return deleted;

      const itemsToMark = page.docs.filter((entry) => entry.data().deletedAt == null);
      if (itemsToMark.length > 0) {
        const markBatch = writeBatch(this.firestore);
        for (const item of itemsToMark) {
          markBatch.update(item.ref, {
            deletedAt: serverTimestamp(),
            updatedBy: command.actorUid,
            updatedAt: serverTimestamp(),
          });
        }
        await markBatch.commit();
      }

      const deleteBatch = writeBatch(this.firestore);
      for (const item of page.docs) deleteBatch.delete(item.ref);
      await deleteBatch.commit();
      deleted += page.size;
      onProgress?.({
        phase: 'items',
        deletedDocuments: deletedBefore + deleted,
        completed: false,
      });
    }
  }

  private async deletePurchaseSessions(
    listId: string,
    deletedBefore: number,
    onProgress?: (progress: PurgeProgress) => void,
  ): Promise<number> {
    const sessionPath = firestorePaths.purchaseSessions(listId);
    return purgePurchaseSessionsPaginated(
      {
        loadSessionPage: async () => {
          const page = await getDocsFromServer(
            query(collection(this.firestore, sessionPath), limit(PURGE_PAGE_SIZE)),
          );
          return page.docs.map((entry) => ({
            id: entry.id,
            status: readPurchaseSessionStatus(entry.data()),
          }));
        },
        deleteRecordPage: async (sessionId) => {
          const records = await getDocsFromServer(
            query(
              collection(this.firestore, firestorePaths.purchaseSessionRecords(listId, sessionId)),
              limit(PURGE_PAGE_SIZE),
            ),
          );
          if (records.empty) return 0;
          const batch = writeBatch(this.firestore);
          for (const record of records.docs) batch.delete(record.ref);
          await batch.commit();
          return records.size;
        },
        deleteSessionPage: async (sessionIds) => {
          const batch = writeBatch(this.firestore);
          for (const sessionId of sessionIds) {
            batch.delete(doc(this.firestore, firestorePaths.purchaseSession(listId, sessionId)));
          }
          await batch.commit();
        },
      },
      (phase, deleted) => {
        onProgress?.({
          phase,
          deletedDocuments: deletedBefore + deleted,
          completed: false,
        });
      },
    );
  }

  private async deleteSubcollection(
    listId: string,
    collectionName: 'priceRecords' | 'activity',
    phase: PurgePhase,
    deletedBefore: number,
    onProgress?: (progress: PurgeProgress) => void,
  ): Promise<number> {
    let deleted = 0;
    const path = `${firestorePaths.list(listId)}/${collectionName}`;
    while (true) {
      const page = await getDocsFromServer(
        query(collection(this.firestore, path), limit(PURGE_PAGE_SIZE)),
      );
      if (page.empty) return deleted;
      const batch = writeBatch(this.firestore);
      for (const entry of page.docs) batch.delete(entry.ref);
      await batch.commit();
      deleted += page.size;
      onProgress?.({
        phase,
        deletedDocuments: deletedBefore + deleted,
        completed: false,
      });
    }
  }

  private async deleteNonOwnerMembers(
    command: ListMutationCommand,
    deletedBefore: number,
    onProgress?: (progress: PurgeProgress) => void,
  ): Promise<number> {
    let deleted = 0;
    while (true) {
      const page = await getDocsFromServer(
        query(
          collection(this.firestore, firestorePaths.listMembers(command.listId)).withConverter(
            listMemberConverter,
          ),
          limit(PURGE_PAGE_SIZE),
        ),
      );
      const removable = page.docs.filter((entry) => entry.id !== command.actorUid);
      if (removable.length === 0) return deleted;
      const batch = writeBatch(this.firestore);
      for (const member of removable) batch.delete(member.ref);
      await batch.commit();
      deleted += removable.length;
      onProgress?.({
        phase: 'members',
        deletedDocuments: deletedBefore + deleted,
        completed: false,
      });
    }
  }

  private async deleteOutgoingInvitations(
    command: ListMutationCommand,
    deletedBefore: number,
    onProgress?: (progress: PurgeProgress) => void,
  ): Promise<number> {
    let deleted = 0;
    while (true) {
      const page = await getDocsFromServer(
        query(
          collection(this.firestore, firestorePaths.invitations).withConverter(invitationConverter),
          where('invitedBy', '==', command.actorUid),
          where('listId', '==', command.listId),
          limit(PURGE_PAGE_SIZE),
        ),
      );
      if (page.empty) return deleted;
      // Invitation Rules can consult related authorization documents. These
      // records are rare, so one delete per request keeps the access-call
      // budget deterministic instead of relying on cross-write cache behavior.
      for (const invitation of page.docs) {
        await deleteDoc(invitation.ref);
        deleted += 1;
        onProgress?.({
          phase: 'invitations',
          deletedDocuments: deletedBefore + deleted,
          completed: false,
        });
      }
    }
  }

  private async bestEffortRemoveIncompleteList(listId: string, actorUid: string): Promise<void> {
    try {
      await this.softDeleteList({ listId, actorUid });
      await this.purgeList({ listId, actorUid });
    } catch {
      // The original duplication error is more actionable. A tombstone, when
      // created, remains visible in trash and can resume the same purge.
    }
  }
}

export function createFirestoreListRepository(
  firestore: Firestore,
  authenticatedUid: string,
): FirestoreListRepository {
  return new FirestoreListRepository(firestore, authenticatedUid);
}
