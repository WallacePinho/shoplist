import {
  collection,
  collectionGroup,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  type Firestore,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';

import type {
  CatalogRepositoryObserver,
  CatalogUsageRepository,
  CatalogUsageSnapshot,
} from '@/features/catalog/application';
import type { CatalogUsageSignal } from '@/features/catalog/domain';
import type { DomainTimestamp, ListItem } from '@/shared/types';
import { normalizeSearchText } from '@/shared/utils';
import { entityIdSchema } from '@/shared/validation/primitives';

import {
  appListConverter,
  listItemConverter,
  listMemberConverter,
  type PersistedListMember,
} from '../converters';
import { firestorePaths } from './paths';

/** Caps concurrent listeners and reads while keeping recent shared lists useful. */
const MAX_TRACKED_LISTS = 12;
const MAX_ITEMS_PER_LIST = 200;

interface SnapshotMetadataState {
  fromCache: boolean;
  hasPendingWrites: boolean;
}

interface TrackedListState {
  listReady: boolean;
  listActive: boolean;
  listMetadata: SnapshotMetadataState;
  itemsReady: boolean;
  items: readonly ListItem[];
  itemsMetadata: SnapshotMetadataState;
  listUnsubscribe: Unsubscribe;
  itemsUnsubscribe: Unsubscribe | null;
}

interface MutableUsageSignal {
  catalogSource?: CatalogUsageSignal['catalogSource'];
  catalogItemId?: string | null;
  itemNameSnapshot: string;
  occurrenceCount: number;
  lastUsedAt?: DomainTimestamp | null;
}

function membershipListId(snapshot: QueryDocumentSnapshot<PersistedListMember>): string {
  const listDocument = snapshot.ref.parent.parent;
  if (listDocument === null || listDocument.parent.id !== firestorePaths.lists) {
    throw new Error('Membership encontrada fora de uma lista válida.');
  }
  return listDocument.id;
}

function usageTimestamp(item: ListItem): DomainTimestamp {
  return item.completedAt ?? item.updatedAt;
}

function usageIdentity(
  item: ListItem,
  actorUid: string,
): {
  readonly key: string;
  readonly source?: CatalogUsageSignal['catalogSource'];
  readonly itemId?: string;
} {
  const hasSafeGlobalReference = item.catalogSource === 'global' && item.catalogItemId != null;
  const hasOwnedPersonalReference =
    item.catalogSource === 'personal' && item.catalogItemId != null && item.createdBy === actorUid;
  if (hasSafeGlobalReference || hasOwnedPersonalReference) {
    return {
      key: `${item.catalogSource}:${item.catalogItemId}`,
      source: item.catalogSource ?? undefined,
      itemId: item.catalogItemId ?? undefined,
    };
  }
  return { key: `snapshot:${normalizeSearchText(item.name)}` };
}

/**
 * Aggregates list-item snapshots without dereferencing somebody else's private
 * catalog. A personal reference is emitted only when the current actor created
 * that list item; otherwise its already-shared name snapshot is sufficient.
 */
export function deriveCatalogUsageSignals(
  items: readonly ListItem[],
  actorUid: string,
): readonly CatalogUsageSignal[] {
  const parsedActorUid = entityIdSchema.parse(actorUid);
  const aggregate = new Map<string, MutableUsageSignal>();

  for (const item of items) {
    if (item.deletedAt != null) continue;
    const identity = usageIdentity(item, parsedActorUid);
    const timestamp = usageTimestamp(item);
    const current = aggregate.get(identity.key);
    if (current === undefined) {
      aggregate.set(identity.key, {
        catalogSource: identity.source,
        catalogItemId: identity.itemId,
        itemNameSnapshot: item.name,
        occurrenceCount: 1,
        lastUsedAt: timestamp,
      });
      continue;
    }

    current.occurrenceCount += 1;
    if ((timestamp.toMillis() ?? -1) > (current.lastUsedAt?.toMillis() ?? -1)) {
      current.lastUsedAt = timestamp;
      current.itemNameSnapshot = item.name;
    }
  }

  return [...aggregate.values()].sort(
    (left, right) =>
      right.occurrenceCount - left.occurrenceCount ||
      (right.lastUsedAt?.toMillis() ?? -1) - (left.lastUsedAt?.toMillis() ?? -1) ||
      normalizeSearchText(left.itemNameSnapshot).localeCompare(
        normalizeSearchText(right.itemNameSnapshot),
        'pt-BR',
      ),
  );
}

export class FirestoreCatalogUsageRepository implements CatalogUsageRepository {
  constructor(
    private readonly firestore: Firestore,
    private readonly authenticatedUid: string,
  ) {
    entityIdSchema.parse(authenticatedUid);
  }

  watchUsage(
    actorUid: string,
    observer: CatalogRepositoryObserver<CatalogUsageSnapshot>,
  ): Unsubscribe {
    this.assertActor(actorUid);
    let membershipReady = false;
    let membershipMetadata: SnapshotMetadataState = {
      fromCache: false,
      hasPendingWrites: false,
    };
    const trackedLists = new Map<string, TrackedListState>();

    const emit = () => {
      if (!membershipReady) return;
      const states = [...trackedLists.values()];
      if (states.some((state) => !state.listReady || !state.itemsReady)) return;
      observer.next({
        signals: deriveCatalogUsageSignals(
          states.flatMap((state) => state.items),
          actorUid,
        ),
        fromCache:
          membershipMetadata.fromCache ||
          states.some((state) => state.listMetadata.fromCache || state.itemsMetadata.fromCache),
        hasPendingWrites:
          membershipMetadata.hasPendingWrites ||
          states.some(
            (state) => state.listMetadata.hasPendingWrites || state.itemsMetadata.hasPendingWrites,
          ),
      });
    };

    const stopItems = (state: TrackedListState) => {
      state.itemsUnsubscribe?.();
      state.itemsUnsubscribe = null;
      state.items = [];
      state.itemsReady = true;
      state.itemsMetadata = { fromCache: false, hasPendingWrites: false };
    };

    const startItems = (listId: string, state: TrackedListState) => {
      if (state.itemsUnsubscribe !== null) return;
      state.itemsReady = false;
      const itemsQuery = query(
        collection(this.firestore, firestorePaths.listItems(listId)).withConverter(
          listItemConverter,
        ),
        where('deletedAt', '==', null),
        orderBy('updatedAt', 'desc'),
        limit(MAX_ITEMS_PER_LIST),
      );
      state.itemsUnsubscribe = onSnapshot(
        itemsQuery,
        { includeMetadataChanges: true },
        (snapshot) => {
          state.items = snapshot.docs.map((entry) => entry.data());
          state.itemsReady = true;
          state.itemsMetadata = {
            fromCache: snapshot.metadata.fromCache,
            hasPendingWrites: snapshot.metadata.hasPendingWrites,
          };
          emit();
        },
        (error) => observer.error(error),
      );
    };

    const startList = (listId: string) => {
      const state: TrackedListState = {
        listReady: false,
        listActive: false,
        listMetadata: { fromCache: false, hasPendingWrites: false },
        itemsReady: false,
        items: [],
        itemsMetadata: { fromCache: false, hasPendingWrites: false },
        listUnsubscribe: () => undefined,
        itemsUnsubscribe: null,
      };
      trackedLists.set(listId, state);
      state.listUnsubscribe = onSnapshot(
        doc(this.firestore, firestorePaths.list(listId)).withConverter(appListConverter),
        { includeMetadataChanges: true },
        (snapshot) => {
          state.listReady = true;
          state.listActive = snapshot.exists() && snapshot.data().deletedAt == null;
          state.listMetadata = {
            fromCache: snapshot.metadata.fromCache,
            hasPendingWrites: snapshot.metadata.hasPendingWrites,
          };
          if (state.listActive) startItems(listId, state);
          else stopItems(state);
          emit();
        },
        (error) => observer.error(error),
      );
    };

    const stopList = (listId: string) => {
      const state = trackedLists.get(listId);
      if (state === undefined) return;
      state.listUnsubscribe();
      state.itemsUnsubscribe?.();
      trackedLists.delete(listId);
    };

    const membershipsQuery = query(
      collectionGroup(this.firestore, 'members').withConverter(listMemberConverter),
      where('uid', '==', actorUid),
      orderBy('joinedAt', 'desc'),
      limit(MAX_TRACKED_LISTS),
    );
    const membershipsUnsubscribe = onSnapshot(
      membershipsQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        const nextListIds = new Set(snapshot.docs.map(membershipListId));
        for (const listId of trackedLists.keys()) {
          if (!nextListIds.has(listId)) stopList(listId);
        }
        for (const listId of nextListIds) {
          if (!trackedLists.has(listId)) startList(listId);
        }
        membershipReady = true;
        membershipMetadata = {
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        };
        emit();
      },
      (error) => observer.error(error),
    );

    return () => {
      membershipsUnsubscribe();
      for (const listId of [...trackedLists.keys()]) stopList(listId);
    };
  }

  private assertActor(actorUid: string): void {
    if (entityIdSchema.parse(actorUid) !== this.authenticatedUid) {
      throw new Error('Você não tem permissão para consultar este histórico de uso.');
    }
  }
}
