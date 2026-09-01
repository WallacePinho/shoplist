import {
  collection,
  doc,
  getDocFromServer,
  getDocsFromServer,
  increment,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';

import type {
  CancelPurchaseSessionCommand,
  FinalizePurchaseSessionCommand,
  PurchaseFinalizationProgress,
  PurchaseFinalizationResult,
  SetStoreArchivedCommand,
  ShoppingRepository,
  ShoppingRepositoryObserver,
  StartPurchaseSessionCommand,
  StoreCommand,
  StoreMutationCommand,
  StoresSnapshot,
  UpdatePurchaseItemCommand,
  UpdateStoreCommand,
} from '@/features/shopping/application';
import {
  calculatePurchaseBudgetSummary,
  mergeShoppingItems,
  resolveStoreSnapshot,
  type ActivePurchaseSessionSnapshot,
  type PurchaseSessionRecordsSnapshot,
  type ShoppingItemsSnapshot,
} from '@/features/shopping/domain';
import type { ListItem, PriceRecord, PurchaseSession, Store } from '@/shared/types';
import { buildSearchIndex } from '@/shared/utils';
import { storeInputSchema } from '@/shared/validation';
import { entityIdSchema } from '@/shared/validation/primitives';

import {
  appListConverter,
  listItemConverter,
  priceRecordConverter,
  purchaseSessionConverter,
  purchaseSessionItemRecordConverter,
  storeConverter,
  type PersistedAppList,
  type PersistedListItem,
  type PersistedPurchaseSession,
  type PersistedPurchaseSessionItemRecord,
  type PersistedStore,
} from '../converters';
import { firestorePaths } from './paths';

const MATERIALIZATION_BATCH_SIZE = 100;
const CARRYOVER_BATCH_SIZE = 100;

export class FirestoreShoppingAuthorizationError extends Error {
  readonly code = 'permission-denied';

  constructor(message = 'Somente o proprietário pode gerenciar esta sessão de compra.') {
    super(message);
    this.name = 'FirestoreShoppingAuthorizationError';
  }
}

export class FirestoreShoppingConflictError extends Error {
  readonly code = 'failed-precondition';

  constructor(message: string) {
    super(message);
    this.name = 'FirestoreShoppingConflictError';
  }
}

export class FirestoreShoppingOfflineError extends Error {
  readonly code = 'unavailable';

  constructor(message = 'Conecte-se à internet para iniciar ou finalizar uma compra.') {
    super(message);
    this.name = 'FirestoreShoppingOfflineError';
  }
}

function chunks<T>(values: readonly T[], size: number): readonly (readonly T[])[] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    result.push(values.slice(index, index + size));
  }
  return result;
}

function sessionDocumentData(
  command: StartPurchaseSessionCommand,
  listNameSnapshot: string,
  defaultStoreNameSnapshot: string | null,
): DocumentData {
  return {
    listId: command.listId,
    listNameSnapshot,
    status: 'active',
    defaultStoreId: command.defaultStoreId,
    defaultStoreNameSnapshot,
    startedBy: command.actorUid,
    startedAt: serverTimestamp(),
    completedBy: null,
    completedByNameSnapshot: null,
    completedAt: null,
    cancelledBy: null,
    cancelledAt: null,
    estimatedTotalCents: null,
    paidTotalCents: null,
    purchasedItemCount: 0,
    pendingItemCount: 0,
    finalizationState: 'none',
    finalizationCommitId: null,
    finalizationStartedAt: null,
    pendingItemsResolution: null,
    pendingListId: null,
    pendingListNameSnapshot: null,
    materializedItemCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function purchaseActivityData(input: {
  readonly actorUid: string;
  readonly actorDisplayName: string | null;
  readonly listId: string;
  readonly sessionId: string;
  readonly type: 'purchase_started' | 'purchase_completed';
}): DocumentData {
  return {
    listId: input.listId,
    type: input.type,
    actorUid: input.actorUid,
    actorNameSnapshot: input.actorDisplayName,
    itemId: null,
    itemNameSnapshot: null,
    memberUid: null,
    memberNameSnapshot: null,
    metadata: { sessionId: input.sessionId },
    createdAt: serverTimestamp(),
    expiresAt: null,
  };
}

function storeDocumentData(command: StoreCommand): DocumentData {
  return {
    ownerUid: command.actorUid,
    name: command.name,
    normalizedName: buildSearchIndex(command.name).normalizedText,
    notes: command.notes ?? null,
    archived: false,
    deletedAt: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function provisionalRecordData(command: UpdatePurchaseItemCommand): DocumentData {
  return {
    listId: command.listId,
    purchaseSessionId: command.sessionId,
    listItemId: command.item.id,
    productKey: command.item.productKey,
    catalogSource: command.item.catalogSource ?? null,
    catalogItemId: command.item.catalogItemId ?? null,
    itemNameSnapshot: command.item.name,
    categoryNameSnapshot: command.item.categoryNameSnapshot ?? null,
    quantity: command.quantity,
    unit: command.item.unit ?? null,
    purchased: command.purchased,
    paidUnitPriceCents: command.paidUnitPriceCents,
    paidTotalPriceCents: command.paidTotalPriceCents,
    storeOverrideId: command.storeOverrideId,
    storeOverrideNameSnapshot: command.storeOverrideNameSnapshot,
    updatedBy: command.actorUid,
    createdAt: command.existingRecord?.createdAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function carryoverItemData(item: ListItem, targetListId: string, actorUid: string): DocumentData {
  return {
    listId: targetListId,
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
    tags: item.tags ?? [],
    estimatedUnitPriceCents: item.estimatedUnitPriceCents ?? null,
    estimatedTotalPriceCents: item.estimatedTotalPriceCents ?? null,
    paidUnitPriceCents: null,
    paidTotalPriceCents: null,
    storeOverrideId: null,
    storeNameSnapshot: null,
    targetPerson: item.targetPerson ?? null,
    links: item.links ?? [],
    recurring: item.recurring ?? null,
    wishlistStatus: item.wishlistStatus ?? null,
    completed: false,
    completedAt: null,
    completedBy: null,
    sortOrder: item.sortOrder ?? 0,
    deletedAt: null,
    createdBy: actorUid,
    createdAt: serverTimestamp(),
    updatedBy: actorUid,
    updatedAt: serverTimestamp(),
  };
}

function carryoverListData(
  source: PersistedAppList,
  targetName: string,
  targetOwnerUid: string,
): DocumentData {
  const index = buildSearchIndex(targetName);
  return {
    name: targetName,
    normalizedName: index.normalizedText,
    searchTokens: index.tokens,
    searchPrefixes: index.prefixes,
    description: source.description ?? null,
    type: 'shopping',
    categoryId: source.categoryId ?? null,
    categoryNameSnapshot: source.categoryNameSnapshot ?? null,
    ownerUid: targetOwnerUid,
    status: 'active',
    budgetCents: source.budgetCents ?? null,
    sortMode: source.sortMode,
    completedItemsBehavior: source.completedItemsBehavior,
    activePurchaseSessionId: null,
    deletedAt: null,
    purgeAfter: null,
    purgeState: 'none',
    itemCount: 0,
    completedItemCount: 0,
    estimatedTotalCents: 0,
    paidTotalCents: 0,
    summaryMutationItemId: null,
    createdBy: targetOwnerUid,
    createdAt: serverTimestamp(),
    updatedBy: targetOwnerUid,
    updatedAt: serverTimestamp(),
  };
}

function priceRecordData(input: {
  readonly list: PersistedAppList;
  readonly session: PersistedPurchaseSession;
  readonly view: ReturnType<typeof mergeShoppingItems>[number];
  readonly actorUid: string;
}): Omit<PriceRecord, 'id'> {
  const { item, record } = input.view;
  const store = resolveStoreSnapshot({
    sessionStoreId: input.session.defaultStoreId,
    sessionStoreName: input.session.defaultStoreNameSnapshot,
    overrideStoreId: record ? record.storeOverrideId : item.storeOverrideId,
    overrideStoreName: record ? record.storeOverrideNameSnapshot : item.storeNameSnapshot,
  });
  const totalPriceCents = input.view.paidTotalPriceCents;
  const itemNameSnapshot = record?.itemNameSnapshot ?? item.name;
  const searchIndex = buildSearchIndex(itemNameSnapshot);
  if (input.session.finalizationCommitId === null || input.session.finalizationStartedAt === null) {
    throw new FirestoreShoppingConflictError('A finalização não possui marcador persistido.');
  }
  return {
    listId: input.list.id,
    listNameSnapshot: input.session.listNameSnapshot,
    listItemId: item.id,
    purchaseSessionId: input.session.id,
    finalizationCommitId: input.session.finalizationCommitId,
    productKey: item.productKey,
    catalogSource: item.catalogSource ?? null,
    catalogItemId: item.catalogItemId ?? null,
    itemNameSnapshot,
    normalizedItemName: searchIndex.normalizedText,
    searchTokens: [...searchIndex.tokens],
    searchPrefixes: [...searchIndex.prefixes],
    categoryNameSnapshot: record?.categoryNameSnapshot ?? item.categoryNameSnapshot ?? null,
    storeId: store.storeId,
    storeNameSnapshot: store.storeNameSnapshot,
    quantity: input.view.quantity,
    unitSnapshot: (record?.unit ?? item.unit)?.abbreviation ?? null,
    unitPriceCents: input.view.paidUnitPriceCents,
    priceKnown: totalPriceCents !== null,
    totalPriceCents,
    purchasedAt: input.session.finalizationStartedAt,
    recordedBy: record?.updatedBy ?? item.completedBy ?? input.actorUid,
  };
}

export class FirestoreShoppingRepository implements ShoppingRepository {
  constructor(
    private readonly firestore: Firestore,
    private readonly authenticatedUid: string,
  ) {
    entityIdSchema.parse(authenticatedUid);
  }

  watchStores(actorUid: string, observer: ShoppingRepositoryObserver<StoresSnapshot>): Unsubscribe {
    this.assertActor(actorUid);
    return onSnapshot(
      collection(this.firestore, firestorePaths.stores(actorUid)).withConverter(storeConverter),
      { includeMetadataChanges: true },
      (snapshot) =>
        observer.next({
          stores: snapshot.docs
            .map((document) => document.data())
            .sort((left, right) =>
              left.normalizedName.localeCompare(right.normalizedName, 'pt-BR'),
            ),
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        }),
      observer.error,
    );
  }

  watchShoppingItems(
    listId: string,
    observer: ShoppingRepositoryObserver<ShoppingItemsSnapshot>,
  ): Unsubscribe {
    const parsedListId = entityIdSchema.parse(listId);
    return onSnapshot(
      collection(this.firestore, firestorePaths.listItems(parsedListId)).withConverter(
        listItemConverter,
      ),
      { includeMetadataChanges: true },
      (snapshot) =>
        observer.next({
          items: snapshot.docs
            .map((document) => document.data())
            .filter((item) => item.deletedAt === null),
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        }),
      observer.error,
    );
  }

  watchActiveSession(
    listId: string,
    observer: ShoppingRepositoryObserver<ActivePurchaseSessionSnapshot>,
  ): Unsubscribe {
    const parsedListId = entityIdSchema.parse(listId);
    let sessionUnsubscribe: Unsubscribe | null = null;
    let currentSessionId: string | null = null;
    let currentSession: PurchaseSession | null = null;
    let listFromCache = false;
    let listHasPendingWrites = false;
    let sessionFromCache = false;
    let sessionHasPendingWrites = false;
    let hasSessionSnapshot = false;

    const emit = () => {
      // When a pointer changes, wait for the corresponding session snapshot
      // instead of briefly exposing the previous session under the new ID.
      if (currentSessionId !== null && !hasSessionSnapshot) return;
      observer.next({
        session: currentSession,
        fromCache: listFromCache || sessionFromCache,
        hasPendingWrites: listHasPendingWrites || sessionHasPendingWrites,
      });
    };
    const listReference = doc(this.firestore, firestorePaths.list(parsedListId)).withConverter(
      appListConverter,
    );
    const listUnsubscribe = onSnapshot(
      listReference,
      { includeMetadataChanges: true },
      (listSnapshot) => {
        listFromCache = listSnapshot.metadata.fromCache;
        listHasPendingWrites = listSnapshot.metadata.hasPendingWrites;
        const pointer = listSnapshot.exists()
          ? (listSnapshot.data().activePurchaseSessionId ?? null)
          : null;
        if (pointer === currentSessionId) {
          // Metadata-only acknowledgements on the list document matter. If
          // they are ignored, the first latency-compensated pointer update can
          // leave the UI permanently reporting pending writes.
          emit();
          return;
        }
        sessionUnsubscribe?.();
        sessionUnsubscribe = null;
        currentSessionId = pointer;
        currentSession = null;
        sessionFromCache = false;
        sessionHasPendingWrites = false;
        hasSessionSnapshot = false;
        if (pointer === null) {
          hasSessionSnapshot = true;
          emit();
          return;
        }
        const sessionReference = this.sessionReference(parsedListId, pointer);
        sessionUnsubscribe = onSnapshot(
          sessionReference,
          { includeMetadataChanges: true },
          (sessionSnapshot) => {
            currentSession = sessionSnapshot.exists() ? sessionSnapshot.data() : null;
            sessionFromCache = sessionSnapshot.metadata.fromCache;
            sessionHasPendingWrites = sessionSnapshot.metadata.hasPendingWrites;
            hasSessionSnapshot = true;
            emit();
          },
          observer.error,
        );
      },
      observer.error,
    );
    return () => {
      listUnsubscribe();
      sessionUnsubscribe?.();
    };
  }

  watchSessionRecords(
    listId: string,
    sessionId: string,
    observer: ShoppingRepositoryObserver<PurchaseSessionRecordsSnapshot>,
  ): Unsubscribe {
    const reference = collection(
      this.firestore,
      firestorePaths.purchaseSessionRecords(
        entityIdSchema.parse(listId),
        entityIdSchema.parse(sessionId),
      ),
    ).withConverter(purchaseSessionItemRecordConverter);
    return onSnapshot(
      reference,
      { includeMetadataChanges: true },
      (snapshot) =>
        observer.next({
          records: snapshot.docs.map((document) => document.data()),
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        }),
      observer.error,
    );
  }

  async createStore(command: StoreCommand): Promise<Store> {
    this.assertActor(command.actorUid);
    const parsed = storeInputSchema.parse(command);
    const reference = doc(collection(this.firestore, firestorePaths.stores(command.actorUid)));
    const batch = writeBatch(this.firestore);
    batch.set(reference, storeDocumentData({ ...command, ...parsed }));
    await batch.commit();
    return (
      await getDocFromServer(reference.withConverter(storeConverter))
    ).data() as PersistedStore;
  }

  async updateStore(command: UpdateStoreCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const parsed = storeInputSchema.parse(command);
    await runTransaction(this.firestore, async (transaction) => {
      const reference = this.storeReference(command.actorUid, command.storeId);
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists() || snapshot.data().ownerUid !== command.actorUid) {
        throw new FirestoreShoppingAuthorizationError('Estabelecimento não encontrado.');
      }
      transaction.update(reference, {
        name: parsed.name,
        normalizedName: buildSearchIndex(parsed.name).normalizedText,
        notes: parsed.notes ?? null,
        updatedAt: serverTimestamp(),
      });
    });
  }

  setStoreArchived(command: SetStoreArchivedCommand): Promise<void> {
    this.assertActor(command.actorUid);
    return this.updateStoreFields(command, { archived: command.archived });
  }

  softDeleteStore(command: StoreMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    return this.updateStoreFields(command, { deletedAt: serverTimestamp() });
  }

  restoreStore(command: StoreMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    return this.updateStoreFields(command, { deletedAt: null });
  }

  async purgeStore(command: StoreMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const reference = this.storeReference(command.actorUid, command.storeId);
    await runTransaction(this.firestore, async (transaction) => {
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists() || snapshot.data().deletedAt === null) {
        throw new FirestoreShoppingConflictError(
          'Remova o estabelecimento antes da exclusão permanente.',
        );
      }
      transaction.delete(reference);
    });
  }

  async startSession(command: StartPurchaseSessionCommand): Promise<PurchaseSession> {
    this.assertActor(command.actorUid);
    this.assertOwnerRole(command.role);
    const listId = entityIdSchema.parse(command.listId);
    const sessionReference = doc(
      collection(this.firestore, firestorePaths.purchaseSessions(listId)),
    );
    try {
      await runTransaction(this.firestore, async (transaction) => {
        const listReference = this.listReference(listId);
        const listSnapshot = await transaction.get(listReference);
        if (!listSnapshot.exists())
          throw new FirestoreShoppingConflictError('Lista não encontrada.');
        const list = listSnapshot.data();
        if (list.ownerUid !== command.actorUid) throw new FirestoreShoppingAuthorizationError();
        if (list.type !== 'shopping') {
          throw new FirestoreShoppingConflictError('Esta lista não suporta sessão de compra.');
        }
        if (list.deletedAt !== null || list.status !== 'active') {
          throw new FirestoreShoppingConflictError(
            'A lista precisa estar ativa para iniciar a compra.',
          );
        }
        if (list.activePurchaseSessionId !== null) {
          throw new FirestoreShoppingConflictError(
            'Já existe uma compra em andamento nesta lista.',
          );
        }
        let defaultStoreNameSnapshot = command.defaultStoreNameSnapshot;
        if (command.defaultStoreId !== null) {
          const storeSnapshot = await transaction.get(
            this.storeReference(command.actorUid, command.defaultStoreId),
          );
          if (
            !storeSnapshot.exists() ||
            storeSnapshot.data().ownerUid !== command.actorUid ||
            storeSnapshot.data().deletedAt !== null ||
            storeSnapshot.data().archived
          ) {
            throw new FirestoreShoppingConflictError(
              'O estabelecimento selecionado não está mais disponível.',
            );
          }
          defaultStoreNameSnapshot = storeSnapshot.data().name;
        }
        const activityReference = doc(collection(this.firestore, firestorePaths.activity(listId)));
        transaction.set(
          sessionReference,
          sessionDocumentData(command, list.name, defaultStoreNameSnapshot),
        );
        transaction.update(listReference, {
          activePurchaseSessionId: sessionReference.id,
          updatedBy: command.actorUid,
          updatedAt: serverTimestamp(),
        });
        transaction.set(
          activityReference,
          purchaseActivityData({
            actorUid: command.actorUid,
            actorDisplayName: command.actorDisplayName,
            listId,
            sessionId: sessionReference.id,
            type: 'purchase_started',
          }),
        );
      });
      const snapshot = await getDocFromServer(
        sessionReference.withConverter(purchaseSessionConverter),
      );
      if (!snapshot.exists()) throw new FirestoreShoppingConflictError('Sessão não encontrada.');
      return snapshot.data();
    } catch (error: unknown) {
      throw this.mapOnlineError(error);
    }
  }

  async updatePurchaseItem(command: UpdatePurchaseItemCommand): Promise<void> {
    this.assertActor(command.actorUid);
    if (command.role === 'viewer') throw new FirestoreShoppingAuthorizationError();
    if (command.item.listId !== command.listId) {
      throw new FirestoreShoppingConflictError('O item não pertence a esta lista.');
    }
    const itemReference = doc(
      this.firestore,
      `${firestorePaths.listItems(command.listId)}/${entityIdSchema.parse(command.item.id)}`,
    );
    const recordReference = doc(
      this.firestore,
      `${firestorePaths.purchaseSessionRecords(command.listId, command.sessionId)}/${command.item.id}`,
    );
    const batch = writeBatch(this.firestore);
    const completionFields = command.purchased
      ? command.item.completed
        ? {
            completed: true,
            completedAt: command.item.completedAt,
            completedBy: command.item.completedBy,
          }
        : { completed: true, completedAt: serverTimestamp(), completedBy: command.actorUid }
      : { completed: false, completedAt: null, completedBy: null };
    batch.update(itemReference, {
      quantity: command.quantity,
      paidUnitPriceCents: command.paidUnitPriceCents,
      paidTotalPriceCents: command.paidTotalPriceCents,
      storeOverrideId: command.storeOverrideId,
      storeNameSnapshot: command.storeOverrideNameSnapshot,
      ...completionFields,
      updatedBy: command.actorUid,
      updatedAt: serverTimestamp(),
    });
    batch.set(recordReference, provisionalRecordData(command));
    batch.update(this.listReference(command.listId), {
      completedItemCount: increment(Number(command.purchased) - Number(command.item.completed)),
      paidTotalCents: increment(
        (command.paidTotalPriceCents ?? 0) - (command.item.paidTotalPriceCents ?? 0),
      ),
      summaryMutationItemId: command.item.id,
      updatedBy: command.actorUid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  }

  async cancelSession(command: CancelPurchaseSessionCommand): Promise<void> {
    this.assertActor(command.actorUid);
    this.assertOwnerRole(command.role);
    try {
      await runTransaction(this.firestore, async (transaction) => {
        const listReference = this.listReference(command.listId);
        const sessionReference = this.sessionReference(command.listId, command.sessionId);
        const [listSnapshot, sessionSnapshot] = await Promise.all([
          transaction.get(listReference),
          transaction.get(sessionReference),
        ]);
        if (!listSnapshot.exists() || listSnapshot.data().ownerUid !== command.actorUid) {
          throw new FirestoreShoppingAuthorizationError();
        }
        if (
          !sessionSnapshot.exists() ||
          sessionSnapshot.data().status !== 'active' ||
          sessionSnapshot.data().finalizationState !== 'none' ||
          listSnapshot.data().activePurchaseSessionId !== command.sessionId
        ) {
          throw new FirestoreShoppingConflictError('A sessão não pode mais ser cancelada.');
        }
        transaction.update(sessionReference, {
          status: 'cancelled',
          cancelledBy: command.actorUid,
          cancelledAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        transaction.update(listReference, {
          activePurchaseSessionId: null,
          updatedBy: command.actorUid,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (error: unknown) {
      throw this.mapOnlineError(error);
    }
  }

  async finalizeSession(
    command: FinalizePurchaseSessionCommand,
    onProgress?: (progress: PurchaseFinalizationProgress) => void,
  ): Promise<PurchaseFinalizationResult> {
    this.assertActor(command.actorUid);
    this.assertOwnerRole(command.role);
    if (command.hasPendingWrites) {
      throw new FirestoreShoppingConflictError(
        'Aguarde a sincronização das alterações antes de finalizar a compra.',
      );
    }
    try {
      // An explicit server read fails fast offline; transactions must never be
      // represented as queued/offline success to the user.
      await getDocFromServer(this.listReference(command.listId));
      let session = await this.beginOrResumeFinalization(command, onProgress);
      const list = await this.loadListFromServer(command.listId);
      const [items, records] = await Promise.all([
        this.loadItemsFromServer(command.listId),
        this.loadRecordsFromServer(command.listId, command.sessionId),
      ]);
      const views = mergeShoppingItems(items, records, session.startedAt);
      const summary = calculatePurchaseBudgetSummary(views, list.budgetCents);

      if (session.finalizationState === 'freezing') {
        await this.advanceToMaterializing(command, session);
        session = await this.loadSessionFromServer(command.listId, command.sessionId);
      }

      if (session.finalizationState === 'materializing') {
        const purchased = views.filter((view) => view.purchased);
        await this.materializePriceRecords(command, list, session, purchased, onProgress);
        if (command.resolution === 'create_new_list') {
          const pending = views.filter((view) => !view.purchased).map((view) => view.item);
          await this.materializePendingList(command, list, session, pending, onProgress);
        }
        await this.markFinalizationReady(command, summary, onProgress);
        session = await this.loadSessionFromServer(command.listId, command.sessionId);
      }

      onProgress?.({ phase: 'committing', processedDocuments: 0, totalDocuments: 1 });
      await this.commitFinalization(command, session);
      const completed = await this.loadSessionFromServer(command.listId, command.sessionId);
      onProgress?.({ phase: 'committing', processedDocuments: 1, totalDocuments: 1 });
      return { session: completed, pendingListId: completed.pendingListId };
    } catch (error: unknown) {
      throw this.mapOnlineError(error);
    }
  }

  private async beginOrResumeFinalization(
    command: FinalizePurchaseSessionCommand,
    onProgress?: (progress: PurchaseFinalizationProgress) => void,
  ): Promise<PersistedPurchaseSession> {
    onProgress?.({ phase: 'freezing', processedDocuments: 0, totalDocuments: 1 });
    const generatedCommitId = doc(collection(this.firestore, '_ids')).id;
    const generatedPendingListId =
      command.resolution === 'create_new_list'
        ? doc(collection(this.firestore, firestorePaths.lists)).id
        : null;
    await runTransaction(this.firestore, async (transaction) => {
      const listReference = this.listReference(command.listId);
      const sessionReference = this.sessionReference(command.listId, command.sessionId);
      const [listSnapshot, sessionSnapshot] = await Promise.all([
        transaction.get(listReference),
        transaction.get(sessionReference),
      ]);
      if (!listSnapshot.exists() || listSnapshot.data().ownerUid !== command.actorUid) {
        throw new FirestoreShoppingAuthorizationError();
      }
      if (!sessionSnapshot.exists()) {
        throw new FirestoreShoppingConflictError('Sessão não encontrada.');
      }
      const session = sessionSnapshot.data();
      if (session.status === 'completed') return;
      if (
        session.status !== 'active' ||
        listSnapshot.data().activePurchaseSessionId !== command.sessionId
      ) {
        throw new FirestoreShoppingConflictError('A sessão não está mais ativa.');
      }
      if (session.finalizationState === 'none') {
        transaction.update(sessionReference, {
          finalizationState: 'freezing',
          finalizationCommitId: generatedCommitId,
          finalizationStartedAt: serverTimestamp(),
          pendingItemsResolution: command.resolution,
          pendingListId: generatedPendingListId,
          pendingListNameSnapshot: command.pendingListName ?? null,
          updatedAt: serverTimestamp(),
        });
        return;
      }
      if (
        session.pendingItemsResolution !== command.resolution ||
        (command.resolution === 'create_new_list' && session.pendingListId === null)
      ) {
        throw new FirestoreShoppingConflictError(
          'Retome a finalização usando a opção escolhida anteriormente.',
        );
      }
    });
    onProgress?.({ phase: 'freezing', processedDocuments: 1, totalDocuments: 1 });
    return this.loadSessionFromServer(command.listId, command.sessionId);
  }

  private async advanceToMaterializing(
    command: FinalizePurchaseSessionCommand,
    session: PersistedPurchaseSession,
  ): Promise<void> {
    if (session.finalizationCommitId === null || session.finalizationStartedAt === null) {
      throw new FirestoreShoppingConflictError('O marcador da finalização está incompleto.');
    }
    await runTransaction(this.firestore, async (transaction) => {
      const reference = this.sessionReference(command.listId, command.sessionId);
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists()) throw new FirestoreShoppingConflictError('Sessão não encontrada.');
      if (snapshot.data().finalizationState === 'freezing') {
        transaction.update(reference, {
          finalizationState: 'materializing',
          updatedAt: serverTimestamp(),
        });
      }
    });
  }

  private async materializePriceRecords(
    command: FinalizePurchaseSessionCommand,
    list: PersistedAppList,
    session: PersistedPurchaseSession,
    purchased: readonly ReturnType<typeof mergeShoppingItems>[number][],
    onProgress?: (progress: PurchaseFinalizationProgress) => void,
  ): Promise<void> {
    const existingSnapshot = await getDocsFromServer(
      query(
        collection(this.firestore, firestorePaths.priceRecords(command.listId)).withConverter(
          priceRecordConverter,
        ),
        where('purchaseSessionId', '==', command.sessionId),
      ),
    );
    const existingIds = new Set(
      existingSnapshot.docs
        .map((document) => document.data())
        .filter((record) => record.purchaseSessionId === command.sessionId)
        .map((record) => record.listItemId),
    );
    let processed = existingIds.size;
    onProgress?.({
      phase: 'materializing_history',
      processedDocuments: processed,
      totalDocuments: purchased.length,
    });
    const missing = purchased.filter((view) => !existingIds.has(view.item.id));
    for (const page of chunks(missing, MATERIALIZATION_BATCH_SIZE)) {
      const batch = writeBatch(this.firestore);
      for (const view of page) {
        const recordId = `${command.sessionId}_${view.item.id}`;
        const record = priceRecordData({ list, session, view, actorUid: command.actorUid });
        batch.set(
          doc(this.firestore, `${firestorePaths.priceRecords(command.listId)}/${recordId}`),
          record,
        );
      }
      processed += page.length;
      batch.update(
        doc(this.firestore, firestorePaths.purchaseSession(command.listId, command.sessionId)),
        {
          materializedItemCount: processed,
          updatedAt: serverTimestamp(),
        },
      );
      await batch.commit();
      onProgress?.({
        phase: 'materializing_history',
        processedDocuments: processed,
        totalDocuments: purchased.length,
      });
    }
  }

  private async materializePendingList(
    command: FinalizePurchaseSessionCommand,
    sourceList: PersistedAppList,
    session: PersistedPurchaseSession,
    pendingItems: readonly ListItem[],
    onProgress?: (progress: PurchaseFinalizationProgress) => void,
  ): Promise<void> {
    const pendingListId = session.pendingListId;
    const pendingListName = session.pendingListNameSnapshot;
    if (pendingListId === null || pendingListName === null) {
      throw new FirestoreShoppingConflictError('A lista de pendentes não foi preparada.');
    }
    await this.ensurePendingList(command, sourceList, pendingListId, pendingListName);
    const existingSnapshot = await getDocsFromServer(
      collection(this.firestore, firestorePaths.listItems(pendingListId)),
    );
    const existingIds = new Set(existingSnapshot.docs.map((document) => document.id));
    let processed = existingIds.size;
    onProgress?.({
      phase: 'copying_pending_items',
      processedDocuments: processed,
      totalDocuments: pendingItems.length,
    });
    const missing = pendingItems.filter((item) => !existingIds.has(item.id));
    for (const page of chunks(missing, CARRYOVER_BATCH_SIZE)) {
      const batch = writeBatch(this.firestore);
      for (const item of page) {
        batch.set(
          doc(this.firestore, `${firestorePaths.listItems(pendingListId)}/${item.id}`),
          carryoverItemData(item, pendingListId, command.actorUid),
        );
      }
      await batch.commit();
      processed += page.length;
      onProgress?.({
        phase: 'copying_pending_items',
        processedDocuments: processed,
        totalDocuments: pendingItems.length,
      });
    }
    await runTransaction(this.firestore, async (transaction) => {
      const reference = this.listReference(pendingListId);
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists())
        throw new FirestoreShoppingConflictError('Lista de pendentes ausente.');
      transaction.update(reference, {
        itemCount: pendingItems.length,
        completedItemCount: 0,
        estimatedTotalCents: calculatePurchaseBudgetSummary(
          mergeShoppingItems(pendingItems, []),
          sourceList.budgetCents,
        ).estimatedTotalCents,
        paidTotalCents: 0,
        updatedBy: command.actorUid,
        updatedAt: serverTimestamp(),
      });
    });
  }

  private async ensurePendingList(
    command: FinalizePurchaseSessionCommand,
    sourceList: PersistedAppList,
    pendingListId: string,
    pendingListName: string,
  ): Promise<void> {
    const targetReference = this.listReference(pendingListId);
    try {
      const targetSnapshot = await getDocFromServer(targetReference);
      if (targetSnapshot.exists()) {
        if (targetSnapshot.data().ownerUid !== command.actorUid) {
          throw new FirestoreShoppingConflictError('A lista de pendentes está inconsistente.');
        }
        return;
      }
    } catch (error: unknown) {
      // A nonexistent list is intentionally unreadable. Its deterministic ID
      // is reserved in the frozen session, and the atomic list+owner write is
      // the authority check. On retry, the new membership makes it readable.
      if (!this.isPermissionDenied(error)) throw error;
    }

    const batch = writeBatch(this.firestore);
    batch.set(
      doc(this.firestore, firestorePaths.list(pendingListId)),
      carryoverListData(sourceList, pendingListName, command.actorUid),
    );
    batch.set(
      doc(this.firestore, `${firestorePaths.listMembers(pendingListId)}/${command.actorUid}`),
      {
        uid: command.actorUid,
        role: 'owner',
        joinedAt: serverTimestamp(),
        invitedBy: null,
        displayNameSnapshot: command.actorDisplayName,
        photoURLSnapshot: null,
      },
    );
    try {
      await batch.commit();
    } catch (error: unknown) {
      // A lost success response is recoverable: the retry can now read the
      // list. An inaccessible collision remains a hard conflict.
      try {
        const recovered = await getDocFromServer(targetReference);
        if (recovered.exists() && recovered.data().ownerUid === command.actorUid) return;
      } catch {
        // Preserve the original write failure below.
      }
      throw error;
    }
  }

  private async markFinalizationReady(
    command: FinalizePurchaseSessionCommand,
    summary: ReturnType<typeof calculatePurchaseBudgetSummary>,
    onProgress?: (progress: PurchaseFinalizationProgress) => void,
  ): Promise<void> {
    onProgress?.({ phase: 'ready', processedDocuments: 0, totalDocuments: 1 });
    await runTransaction(this.firestore, async (transaction) => {
      const reference = this.sessionReference(command.listId, command.sessionId);
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists()) throw new FirestoreShoppingConflictError('Sessão não encontrada.');
      if (snapshot.data().finalizationState === 'materializing') {
        transaction.update(reference, {
          estimatedTotalCents: summary.purchasedEstimatedTotalCents,
          paidTotalCents: summary.paidTotalCents,
          purchasedItemCount: summary.purchasedItemCount,
          pendingItemCount: summary.pendingItemCount,
          materializedItemCount: summary.purchasedItemCount,
          finalizationState: 'ready',
          updatedAt: serverTimestamp(),
        });
      }
    });
    onProgress?.({ phase: 'ready', processedDocuments: 1, totalDocuments: 1 });
  }

  private async commitFinalization(
    command: FinalizePurchaseSessionCommand,
    expectedSession: PersistedPurchaseSession,
  ): Promise<void> {
    await runTransaction(this.firestore, async (transaction) => {
      const listReference = this.listReference(command.listId);
      const sessionReference = this.sessionReference(command.listId, command.sessionId);
      const [listSnapshot, sessionSnapshot] = await Promise.all([
        transaction.get(listReference),
        transaction.get(sessionReference),
      ]);
      if (!listSnapshot.exists() || listSnapshot.data().ownerUid !== command.actorUid) {
        throw new FirestoreShoppingAuthorizationError();
      }
      if (!sessionSnapshot.exists())
        throw new FirestoreShoppingConflictError('Sessão não encontrada.');
      const session = sessionSnapshot.data();
      if (session.status === 'completed') return;
      if (
        session.finalizationState !== 'ready' ||
        session.finalizationCommitId !== expectedSession.finalizationCommitId ||
        listSnapshot.data().activePurchaseSessionId !== command.sessionId
      ) {
        throw new FirestoreShoppingConflictError('A finalização ainda não está pronta.');
      }
      const activityReference = doc(
        collection(this.firestore, firestorePaths.activity(command.listId)),
      );
      transaction.update(sessionReference, {
        status: 'completed',
        completedBy: command.actorUid,
        completedByNameSnapshot: command.actorDisplayName,
        completedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      transaction.update(listReference, {
        activePurchaseSessionId: null,
        status: command.resolution === 'keep_in_list' ? listSnapshot.data().status : 'completed',
        updatedBy: command.actorUid,
        updatedAt: serverTimestamp(),
      });
      transaction.set(
        activityReference,
        purchaseActivityData({
          actorUid: command.actorUid,
          actorDisplayName: command.actorDisplayName,
          listId: command.listId,
          sessionId: command.sessionId,
          type: 'purchase_completed',
        }),
      );
    });
  }

  private async updateStoreFields(
    command: StoreMutationCommand,
    fields: DocumentData,
  ): Promise<void> {
    await runTransaction(this.firestore, async (transaction) => {
      const reference = this.storeReference(command.actorUid, command.storeId);
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists() || snapshot.data().ownerUid !== command.actorUid) {
        throw new FirestoreShoppingAuthorizationError('Estabelecimento não encontrado.');
      }
      transaction.update(reference, { ...fields, updatedAt: serverTimestamp() });
    });
  }

  private async loadListFromServer(listId: string): Promise<PersistedAppList> {
    const snapshot = await getDocFromServer(this.listReference(listId));
    if (!snapshot.exists()) throw new FirestoreShoppingConflictError('Lista não encontrada.');
    return snapshot.data();
  }

  private async loadSessionFromServer(
    listId: string,
    sessionId: string,
  ): Promise<PersistedPurchaseSession> {
    const snapshot = await getDocFromServer(this.sessionReference(listId, sessionId));
    if (!snapshot.exists()) throw new FirestoreShoppingConflictError('Sessão não encontrada.');
    return snapshot.data();
  }

  private async loadItemsFromServer(listId: string): Promise<readonly PersistedListItem[]> {
    const snapshot = await getDocsFromServer(
      collection(this.firestore, firestorePaths.listItems(listId)).withConverter(listItemConverter),
    );
    return snapshot.docs
      .map((document) => document.data())
      .filter((item) => item.deletedAt === null);
  }

  private async loadRecordsFromServer(
    listId: string,
    sessionId: string,
  ): Promise<readonly PersistedPurchaseSessionItemRecord[]> {
    const snapshot = await getDocsFromServer(
      collection(
        this.firestore,
        firestorePaths.purchaseSessionRecords(listId, sessionId),
      ).withConverter(purchaseSessionItemRecordConverter),
    );
    return snapshot.docs.map((document) => document.data());
  }

  private listReference(listId: string): DocumentReference<PersistedAppList> {
    return doc(this.firestore, firestorePaths.list(entityIdSchema.parse(listId))).withConverter(
      appListConverter,
    );
  }

  private sessionReference(
    listId: string,
    sessionId: string,
  ): DocumentReference<PersistedPurchaseSession> {
    return doc(this.firestore, firestorePaths.purchaseSession(listId, sessionId)).withConverter(
      purchaseSessionConverter,
    );
  }

  private storeReference(uid: string, storeId: string): DocumentReference<PersistedStore> {
    return doc(
      this.firestore,
      `${firestorePaths.stores(entityIdSchema.parse(uid))}/${entityIdSchema.parse(storeId)}`,
    ).withConverter(storeConverter);
  }

  private assertActor(actorUid: string): void {
    if (entityIdSchema.parse(actorUid) !== this.authenticatedUid) {
      throw new FirestoreShoppingAuthorizationError(
        'A identidade autenticada não corresponde à ação.',
      );
    }
  }

  private assertOwnerRole(role: StartPurchaseSessionCommand['role']): void {
    if (role !== 'owner') throw new FirestoreShoppingAuthorizationError();
  }

  private mapOnlineError(error: unknown): unknown {
    if (
      error instanceof FirestoreShoppingConflictError ||
      error instanceof FirestoreShoppingAuthorizationError
    ) {
      return error;
    }
    if (typeof error === 'object' && error !== null && 'code' in error) {
      const code = String(error.code);
      if (code.includes('unavailable') || code.includes('deadline-exceeded')) {
        return new FirestoreShoppingOfflineError();
      }
    }
    return error;
  }

  private isPermissionDenied(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      String(error.code).includes('permission-denied')
    );
  }
}
