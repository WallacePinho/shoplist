import {
  collection,
  deleteDoc,
  doc,
  increment,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  writeBatch,
  type DocumentData,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';

import type {
  CreateListItemCommand,
  ListItemMutationCommand,
  ListItemRepository,
  ReorderListItemsCommand,
  SetListItemCompletionCommand,
  UpdateListItemCommand,
  WatchListItemsInput,
  ItemRepositoryObserver,
  ListItemSummarySnapshot,
  ListItemsSnapshot,
} from '@/features/items/application';
import type { ActivityType, ListItem } from '@/shared/types';
import { listItemInputSchema } from '@/shared/validation';
import { entityIdSchema } from '@/shared/validation/primitives';

import { listItemConverter, listItemDocumentSchema } from '../converters';
import { firestorePaths } from './paths';

const REORDER_BATCH_SIZE = 450;
const ACTIVITY_RETENTION_MILLISECONDS = 90 * 24 * 60 * 60 * 1_000;

type ItemActivityType = Extract<ActivityType, `item_${string}`>;

interface SummaryContribution {
  readonly itemCount: number;
  readonly completedItemCount: number;
  readonly estimatedTotalCents: number;
  readonly paidTotalCents: number;
}

function contribution(summary: ListItemSummarySnapshot): SummaryContribution {
  if (summary.deleted) {
    return { itemCount: 0, completedItemCount: 0, estimatedTotalCents: 0, paidTotalCents: 0 };
  }
  return {
    itemCount: 1,
    completedItemCount: summary.completed ? 1 : 0,
    estimatedTotalCents: summary.estimatedTotalCents,
    paidTotalCents: summary.paidTotalCents,
  };
}

function summaryDelta(
  previous: ListItemSummarySnapshot,
  next: ListItemSummarySnapshot,
): SummaryContribution {
  const before = contribution(previous);
  const after = contribution(next);
  return {
    itemCount: after.itemCount - before.itemCount,
    completedItemCount: after.completedItemCount - before.completedItemCount,
    estimatedTotalCents: after.estimatedTotalCents - before.estimatedTotalCents,
    paidTotalCents: after.paidTotalCents - before.paidTotalCents,
  };
}

function summaryFromContent(
  content: Pick<
    CreateListItemCommand['content'],
    'estimatedTotalPriceCents' | 'paidTotalPriceCents'
  >,
): ListItemSummarySnapshot {
  return {
    completed: false,
    deleted: false,
    estimatedTotalCents: content.estimatedTotalPriceCents ?? 0,
    paidTotalCents: content.paidTotalPriceCents ?? 0,
  };
}

function itemActivityDocumentData(input: {
  readonly actorUid: string;
  readonly actorNameSnapshot: string | null;
  readonly itemId: string;
  readonly itemNameSnapshot: string;
  readonly listId: string;
  readonly type: ItemActivityType;
}): DocumentData {
  return {
    listId: input.listId,
    type: input.type,
    actorUid: input.actorUid,
    actorNameSnapshot: input.actorNameSnapshot,
    itemId: input.itemId,
    itemNameSnapshot: input.itemNameSnapshot,
    memberUid: null,
    memberNameSnapshot: null,
    metadata: {},
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + ACTIVITY_RETENTION_MILLISECONDS),
  };
}

export class FirestoreItemAuthorizationError extends Error {
  readonly code = 'permission-denied';

  constructor() {
    super('A operação de item não pertence ao usuário autenticado.');
    this.name = 'FirestoreItemAuthorizationError';
  }
}

export class FirestoreItemConsistencyError extends Error {
  readonly code = 'failed-precondition';

  constructor(message: string) {
    super(message);
    this.name = 'FirestoreItemConsistencyError';
  }
}

function editableDocumentData(
  fields: UpdateListItemCommand['changes'] | CreateListItemCommand['content'],
): DocumentData {
  const parsed = listItemInputSchema.parse({
    name: fields.name,
    categoryId: fields.categoryId,
    categoryNameSnapshot: fields.categoryNameSnapshot,
    quantity: fields.quantity,
    unit: fields.unit,
    notes: fields.notes,
    priority: fields.priority,
    tags: [...fields.tags],
    estimatedUnitPriceCents: fields.estimatedUnitPriceCents,
    estimatedTotalPriceCents: fields.estimatedTotalPriceCents,
    paidUnitPriceCents: fields.paidUnitPriceCents,
    paidTotalPriceCents: fields.paidTotalPriceCents,
    storeOverrideId: fields.storeOverrideId,
    storeNameSnapshot: fields.storeNameSnapshot,
    targetPerson: fields.targetPerson,
    links: fields.links.map((link) => ({ ...link })),
    recurring: fields.recurring,
    wishlistStatus: fields.wishlistStatus,
    sortOrder: fields.sortOrder,
  });

  return {
    name: parsed.name,
    normalizedName: parsed.normalizedName,
    categoryId: parsed.categoryId ?? null,
    categoryNameSnapshot: parsed.categoryNameSnapshot ?? null,
    quantity: parsed.quantity ?? null,
    unit:
      parsed.unit == null
        ? null
        : {
            id: parsed.unit.id ?? null,
            name: parsed.unit.name,
            abbreviation: parsed.unit.abbreviation,
          },
    notes: parsed.notes ?? null,
    priority: parsed.priority ?? null,
    tags: [...(parsed.tags ?? [])],
    estimatedUnitPriceCents: parsed.estimatedUnitPriceCents ?? null,
    estimatedTotalPriceCents: parsed.estimatedTotalPriceCents ?? null,
    paidUnitPriceCents: parsed.paidUnitPriceCents ?? null,
    paidTotalPriceCents: parsed.paidTotalPriceCents ?? null,
    storeOverrideId: parsed.storeOverrideId ?? null,
    storeNameSnapshot: parsed.storeNameSnapshot ?? null,
    targetPerson: parsed.targetPerson ?? null,
    links: (parsed.links ?? []).map((link) => ({
      id: link.id,
      label: link.label ?? null,
      url: link.url,
    })),
    recurring: parsed.recurring ?? null,
    wishlistStatus: parsed.wishlistStatus ?? null,
    sortOrder: parsed.sortOrder ?? 0,
  };
}

function assertProductIdentity(command: CreateListItemCommand): void {
  const { actorUid, content } = command;
  const productKey = content.productKey.trim();
  if (productKey.length === 0 || productKey.length > 512) {
    throw new FirestoreItemConsistencyError('A identidade estável do item é inválida.');
  }

  if (content.catalogSource === null) {
    if (content.catalogItemId !== null || !/^lineage:.+$/u.test(productKey)) {
      throw new FirestoreItemConsistencyError(
        'Itens independentes exigem origem nula, id de catálogo nulo e productKey de linhagem.',
      );
    }
    return;
  }

  if (content.catalogItemId === null) {
    throw new FirestoreItemConsistencyError('Um snapshot de catálogo exige catalogItemId.');
  }
  const catalogItemId = entityIdSchema.parse(content.catalogItemId);
  const expectedProductKey =
    content.catalogSource === 'global'
      ? `global:${catalogItemId}`
      : `personal:${actorUid}:${catalogItemId}`;
  if (productKey !== expectedProductKey) {
    throw new FirestoreItemConsistencyError(
      'productKey, origem e identificador do catálogo não correspondem.',
    );
  }
}

function canonicalCreatedItem(
  command: CreateListItemCommand,
  itemId: string,
  timestamp: Timestamp,
): ListItem {
  const editable = editableDocumentData(command.content);
  return listItemDocumentSchema.parse({
    id: itemId,
    listId: command.listId,
    productKey: command.content.productKey,
    catalogSource: command.content.catalogSource,
    catalogItemId: command.content.catalogItemId,
    ...editable,
    completed: false,
    completedAt: null,
    completedBy: null,
    deletedAt: null,
    createdBy: command.actorUid,
    createdAt: timestamp,
    updatedBy: command.actorUid,
    updatedAt: timestamp,
  });
}

/**
 * Firestore implementation for independent `lists/{listId}/items/{itemId}`
 * documents. Membership and roles remain authoritative in Security Rules.
 */
export class FirestoreItemRepository implements ListItemRepository {
  private readonly actorNameSnapshot: string | null;

  constructor(
    private readonly firestore: Firestore,
    private readonly authenticatedUid: string,
    authenticatedDisplayName: string | null = null,
  ) {
    entityIdSchema.parse(authenticatedUid);
    const actorNameSnapshot = authenticatedDisplayName?.trim() ?? '';
    if (actorNameSnapshot.length > 120) {
      throw new FirestoreItemConsistencyError('O nome do autor excede o limite permitido.');
    }
    this.actorNameSnapshot = actorNameSnapshot.length === 0 ? null : actorNameSnapshot;
  }

  watchItems(
    input: WatchListItemsInput,
    observer: ItemRepositoryObserver<ListItemsSnapshot>,
  ): Unsubscribe {
    const listId = entityIdSchema.parse(input.listId);
    const source = collection(this.firestore, firestorePaths.listItems(listId)).withConverter(
      listItemConverter,
    );
    return onSnapshot(
      source,
      { includeMetadataChanges: true },
      (snapshot) => {
        const items = snapshot.docs
          .map((entry) => entry.data())
          .filter((item) => input.includeDeleted || item.deletedAt == null);
        observer.next({
          items,
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        });
      },
      (error) => observer.error(error),
    );
  }

  async createItem(command: CreateListItemCommand): Promise<ListItem> {
    this.assertActor(command.actorUid);
    const listId = entityIdSchema.parse(command.listId);
    assertProductIdentity({ ...command, listId });
    const reference = doc(collection(this.firestore, firestorePaths.listItems(listId)));
    const optimisticTimestamp = Timestamp.now();
    const item = canonicalCreatedItem({ ...command, listId }, reference.id, optimisticTimestamp);
    const { id: _documentId, createdAt: _createdAt, updatedAt: _updatedAt, ...document } = item;
    void _documentId;
    void _createdAt;
    void _updatedAt;

    const batch = writeBatch(this.firestore);
    batch.set(reference, {
      ...document,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    this.appendItemActivity(batch, listId, reference.id, item.name, 'item_added', command.actorUid);
    this.updateListSummary(
      batch,
      listId,
      reference.id,
      contribution(summaryFromContent(command.content)),
      command.actorUid,
    );
    await batch.commit();
    return item;
  }

  async updateItem(command: UpdateListItemCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const batch = writeBatch(this.firestore);
    batch.update(this.itemReference(command.listId, command.itemId), {
      ...editableDocumentData(command.changes),
      updatedBy: command.actorUid,
      updatedAt: serverTimestamp(),
    });
    this.appendItemActivity(
      batch,
      command.listId,
      command.itemId,
      command.changes.name,
      'item_updated',
      command.actorUid,
    );
    const nextSummary: ListItemSummarySnapshot = {
      ...command.previousSummary,
      estimatedTotalCents: command.changes.estimatedTotalPriceCents ?? 0,
      paidTotalCents: command.changes.paidTotalPriceCents ?? 0,
    };
    this.updateListSummary(
      batch,
      command.listId,
      command.itemId,
      summaryDelta(command.previousSummary, nextSummary),
      command.actorUid,
    );
    await batch.commit();
  }

  async setCompletion(command: SetListItemCompletionCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const batch = writeBatch(this.firestore);
    batch.update(this.itemReference(command.listId, command.itemId), {
      completed: command.completed,
      completedAt: command.completed ? serverTimestamp() : null,
      completedBy: command.completed ? command.actorUid : null,
      updatedBy: command.actorUid,
      updatedAt: serverTimestamp(),
    });
    this.appendItemActivity(
      batch,
      command.listId,
      command.itemId,
      command.itemNameSnapshot,
      command.completed ? 'item_completed' : 'item_reopened',
      command.actorUid,
    );
    this.updateListSummary(
      batch,
      command.listId,
      command.itemId,
      summaryDelta(command.previousSummary, {
        ...command.previousSummary,
        completed: command.completed,
      }),
      command.actorUid,
    );
    await batch.commit();
  }

  async softDeleteItem(command: ListItemMutationCommand): Promise<void> {
    await this.updateLifecycle(command, { deletedAt: serverTimestamp() }, true, 'item_deleted');
  }

  async restoreItem(command: ListItemMutationCommand): Promise<void> {
    await this.updateLifecycle(command, { deletedAt: null }, false, 'item_restored');
  }

  async purgeItem(command: ListItemMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await deleteDoc(this.itemReference(command.listId, command.itemId));
  }

  async reorderItems(command: ReorderListItemsCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const listId = entityIdSchema.parse(command.listId);
    const uniqueItemIds = new Set<string>();
    const positions = command.positions.map((position) => {
      const itemId = entityIdSchema.parse(position.itemId);
      if (uniqueItemIds.has(itemId)) {
        throw new FirestoreItemConsistencyError('A ordenação contém itens duplicados.');
      }
      if (!Number.isFinite(position.sortOrder)) {
        throw new FirestoreItemConsistencyError('A posição do item deve ser finita.');
      }
      uniqueItemIds.add(itemId);
      return { itemId, sortOrder: position.sortOrder };
    });

    for (let offset = 0; offset < positions.length; offset += REORDER_BATCH_SIZE) {
      const batch = writeBatch(this.firestore);
      for (const position of positions.slice(offset, offset + REORDER_BATCH_SIZE)) {
        batch.update(this.itemReference(listId, position.itemId), {
          sortOrder: position.sortOrder,
          updatedBy: command.actorUid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  }

  private assertActor(actorUid: string): void {
    if (entityIdSchema.parse(actorUid) !== this.authenticatedUid) {
      throw new FirestoreItemAuthorizationError();
    }
  }

  private itemReference(listId: string, itemId: string) {
    return doc(
      this.firestore,
      firestorePaths.listItems(entityIdSchema.parse(listId)),
      entityIdSchema.parse(itemId),
    );
  }

  private async updateLifecycle(
    command: ListItemMutationCommand,
    fields: DocumentData,
    deleted: boolean,
    activityType: 'item_deleted' | 'item_restored',
  ): Promise<void> {
    this.assertActor(command.actorUid);
    const batch = writeBatch(this.firestore);
    batch.update(this.itemReference(command.listId, command.itemId), {
      ...fields,
      updatedBy: command.actorUid,
      updatedAt: serverTimestamp(),
    });
    this.appendItemActivity(
      batch,
      command.listId,
      command.itemId,
      command.itemNameSnapshot,
      activityType,
      command.actorUid,
    );
    this.updateListSummary(
      batch,
      command.listId,
      command.itemId,
      summaryDelta(command.previousSummary, { ...command.previousSummary, deleted }),
      command.actorUid,
    );
    await batch.commit();
  }

  private appendItemActivity(
    batch: ReturnType<typeof writeBatch>,
    listId: string,
    itemId: string,
    itemNameSnapshot: string,
    type: ItemActivityType,
    actorUid: string,
  ): void {
    const parsedListId = entityIdSchema.parse(listId);
    const parsedItemId = entityIdSchema.parse(itemId);
    const activityReference = doc(
      collection(this.firestore, firestorePaths.activity(parsedListId)),
    );
    batch.set(
      activityReference,
      itemActivityDocumentData({
        actorUid,
        actorNameSnapshot: this.actorNameSnapshot,
        itemId: parsedItemId,
        itemNameSnapshot,
        listId: parsedListId,
        type,
      }),
    );
  }

  private updateListSummary(
    batch: ReturnType<typeof writeBatch>,
    listId: string,
    itemId: string,
    delta: SummaryContribution,
    actorUid: string,
  ): void {
    const update: DocumentData = {
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    };
    const changesSummary =
      delta.itemCount !== 0 ||
      delta.completedItemCount !== 0 ||
      delta.estimatedTotalCents !== 0 ||
      delta.paidTotalCents !== 0;
    if (changesSummary) {
      update.summaryMutationItemId = entityIdSchema.parse(itemId);
      if (delta.itemCount !== 0) update.itemCount = increment(delta.itemCount);
      if (delta.completedItemCount !== 0) {
        update.completedItemCount = increment(delta.completedItemCount);
      }
      if (delta.estimatedTotalCents !== 0) {
        update.estimatedTotalCents = increment(delta.estimatedTotalCents);
      }
      if (delta.paidTotalCents !== 0) {
        update.paidTotalCents = increment(delta.paidTotalCents);
      }
    }
    batch.update(doc(this.firestore, firestorePaths.list(entityIdSchema.parse(listId))), update);
  }
}
