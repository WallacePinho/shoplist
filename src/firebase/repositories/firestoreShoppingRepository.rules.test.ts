import { readFileSync } from 'node:fs';

import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setLogLevel,
  Timestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';

import {
  listActivityConverter,
  listItemConverter,
  priceRecordConverter,
  purchaseSessionConverter,
} from '../converters';
import type { PurchaseSession, PurchaseSessionItemRecord } from '@/shared/types';
import { FirestoreShoppingRepository } from './firestoreShoppingRepository';

const PROJECT_ID = process.env.GCLOUD_PROJECT ?? 'shoplist-local';
const RULES = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');
const FIXED_TIME = Timestamp.fromDate(new Date('2026-08-15T12:00:00.000Z'));

let testEnvironment: RulesTestEnvironment;

function emulatorAddress(): { host: string; port: number } {
  const [host = '127.0.0.1', portText = '8080'] = (
    process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
  ).split(':');
  return { host, port: Number(portText) };
}

function context(uid: string): RulesTestContext {
  return testEnvironment.authenticatedContext(uid, {
    email: `${uid}@example.com`,
    email_verified: true,
  });
}

function firestore(uid: string): Firestore {
  return context(uid).firestore() as unknown as Firestore;
}

function repository(uid: string): FirestoreShoppingRepository {
  return new FirestoreShoppingRepository(firestore(uid), uid);
}

async function atStage<T>(label: string, operation: Promise<T>): Promise<T> {
  try {
    return await operation;
  } catch (error: unknown) {
    throw new Error(`Falha no estágio de teste: ${label}`, { cause: error });
  }
}

function listData(overrides: DocumentData = {}): DocumentData {
  return {
    name: 'Compras agosto',
    normalizedName: 'compras agosto',
    searchTokens: ['compras', 'agosto'],
    searchPrefixes: ['c', 'co', 'com', 'compra'],
    description: null,
    type: 'shopping',
    categoryId: null,
    categoryNameSnapshot: null,
    ownerUid: 'owner-a',
    status: 'active',
    budgetCents: 70_000,
    sortMode: 'category',
    completedItemsBehavior: 'move_to_bottom',
    activePurchaseSessionId: null,
    deletedAt: null,
    purgeAfter: null,
    purgeState: 'none',
    itemCount: 2,
    completedItemCount: 0,
    estimatedTotalCents: 1_500,
    paidTotalCents: 0,
    createdBy: 'owner-a',
    createdAt: FIXED_TIME,
    updatedBy: 'owner-a',
    updatedAt: FIXED_TIME,
    ...overrides,
  };
}

function memberData(uid: string, role: 'owner' | 'editor' | 'viewer'): DocumentData {
  return {
    uid,
    role,
    joinedAt: FIXED_TIME,
    invitedBy: role === 'owner' ? null : 'owner-a',
    displayNameSnapshot: uid,
    photoURLSnapshot: null,
  };
}

function itemData(id: string, name: string, estimatedTotalCents = 500): DocumentData {
  return {
    listId: 'list-a',
    productKey: `lineage:${id}`,
    catalogSource: null,
    catalogItemId: null,
    name,
    normalizedName: name.toLocaleLowerCase('pt-BR'),
    categoryId: null,
    categoryNameSnapshot: 'Alimentos',
    quantity: 1,
    unit: { name: 'unidade', abbreviation: 'un.' },
    notes: null,
    priority: null,
    tags: [],
    estimatedUnitPriceCents: estimatedTotalCents,
    estimatedTotalPriceCents: estimatedTotalCents,
    paidUnitPriceCents: null,
    paidTotalPriceCents: null,
    storeOverrideId: null,
    storeNameSnapshot: null,
    targetPerson: null,
    links: [],
    recurring: null,
    wishlistStatus: null,
    completed: false,
    completedAt: null,
    completedBy: null,
    sortOrder: 0,
    deletedAt: null,
    createdBy: 'owner-a',
    createdAt: FIXED_TIME,
    updatedBy: 'owner-a',
    updatedAt: FIXED_TIME,
  };
}

async function seedSharedShoppingList(): Promise<void> {
  await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
    const admin = adminContext.firestore();
    const batch = writeBatch(admin);
    batch.set(doc(admin, 'lists/list-a'), listData());
    batch.set(doc(admin, 'lists/list-a/members/owner-a'), memberData('owner-a', 'owner'));
    batch.set(doc(admin, 'lists/list-a/members/editor-b'), memberData('editor-b', 'editor'));
    batch.set(doc(admin, 'lists/list-a/members/viewer-c'), memberData('viewer-c', 'viewer'));
    batch.set(doc(admin, 'lists/list-a/items/rice'), itemData('rice', 'Arroz', 1_000));
    batch.set(doc(admin, 'lists/list-a/items/milk'), itemData('milk', 'Leite', 500));
    await batch.commit();
  });
}

beforeAll(async () => {
  setLogLevel('silent');
  const { host, port } = emulatorAddress();
  testEnvironment = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host, port, rules: RULES },
  });
});

beforeEach(async () => {
  await testEnvironment.clearFirestore();
});

afterAll(async () => {
  await testEnvironment.cleanup();
});

describe('FirestoreShoppingRepository under Security Rules', () => {
  it('persists stores through their complete soft-delete lifecycle', async () => {
    const ownerRepository = repository('owner-a');
    const store = await ownerRepository.createStore({
      actorUid: 'owner-a',
      name: 'Mercado Central',
      notes: 'Aberto aos domingos',
    });

    await ownerRepository.updateStore({
      actorUid: 'owner-a',
      storeId: store.id,
      name: 'Mercado Central Norte',
      notes: null,
    });
    await ownerRepository.setStoreArchived({
      actorUid: 'owner-a',
      storeId: store.id,
      archived: true,
    });
    await ownerRepository.setStoreArchived({
      actorUid: 'owner-a',
      storeId: store.id,
      archived: false,
    });
    await ownerRepository.softDeleteStore({ actorUid: 'owner-a', storeId: store.id });
    await ownerRepository.restoreStore({ actorUid: 'owner-a', storeId: store.id });
    await ownerRepository.softDeleteStore({ actorUid: 'owner-a', storeId: store.id });
    await ownerRepository.purgeStore({ actorUid: 'owner-a', storeId: store.id });

    expect(
      (await getDoc(doc(firestore('owner-a'), `users/owner-a/stores/${store.id}`))).exists(),
    ).toBe(false);
    await expect(
      getDoc(doc(firestore('stranger-d'), `users/owner-a/stores/${store.id}`)),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('lets an editor purchase while owner alone starts/finalizes and snapshots history', async () => {
    await seedSharedShoppingList();
    const ownerRepository = repository('owner-a');
    const editorRepository = repository('editor-b');
    const viewerRepository = repository('viewer-c');
    const store = await ownerRepository.createStore({
      actorUid: 'owner-a',
      name: 'Carrefour Sulacap',
      notes: null,
    });
    const session = await atStage(
      'iniciar sessão',
      ownerRepository.startSession({
        actorUid: 'owner-a',
        actorDisplayName: 'Wallace',
        listId: 'list-a',
        listName: 'Nome adulterado pelo cliente',
        role: 'owner',
        defaultStoreId: store.id,
        defaultStoreNameSnapshot: 'Nome antigo adulterado',
      }),
    );
    expect(session).toMatchObject({
      listNameSnapshot: 'Compras agosto',
      defaultStoreNameSnapshot: 'Carrefour Sulacap',
      status: 'active',
    });

    const riceSnapshot = await getDoc(
      doc(firestore('editor-b'), 'lists/list-a/items/rice').withConverter(listItemConverter),
    );
    expect(riceSnapshot.exists()).toBe(true);
    const rice = riceSnapshot.data();
    if (rice === undefined) throw new Error('Item de teste ausente.');
    let stopRecordListener: () => void = () => undefined;
    const editorUpdateObservedByOwner = new Promise<PurchaseSessionItemRecord>(
      (resolve, reject) => {
        const timeout = setTimeout(() => {
          stopRecordListener();
          reject(new Error('O update realtime do editor não chegou ao owner.'));
        }, 5_000);
        stopRecordListener = ownerRepository.watchSessionRecords('list-a', session.id, {
          next: (snapshot) => {
            const observed = snapshot.records.find((entry) => entry.listItemId === 'rice');
            if (observed?.purchased !== true) return;
            clearTimeout(timeout);
            stopRecordListener();
            resolve(observed);
          },
          error: (error) => {
            clearTimeout(timeout);
            stopRecordListener();
            reject(error instanceof Error ? error : new Error('Listener realtime falhou.'));
          },
        });
      },
    );
    await atStage(
      'editor atualizar compra',
      editorRepository.updatePurchaseItem({
        actorUid: 'editor-b',
        listId: 'list-a',
        sessionId: session.id,
        role: 'editor',
        item: rice,
        existingRecord: null,
        purchased: true,
        quantity: 2,
        paidUnitPriceCents: 600,
        paidTotalPriceCents: 1_200,
        storeOverrideId: null,
        storeOverrideNameSnapshot: null,
      }),
    );
    await expect(editorUpdateObservedByOwner).resolves.toMatchObject({
      updatedBy: 'editor-b',
      purchased: true,
      paidTotalPriceCents: 1_200,
    });
    expect((await getDoc(doc(firestore('editor-b'), 'lists/list-a'))).data()).toMatchObject({
      completedItemCount: 1,
      paidTotalCents: 1_200,
      summaryMutationItemId: 'rice',
    });
    await expect(
      viewerRepository.updatePurchaseItem({
        actorUid: 'viewer-c',
        listId: 'list-a',
        sessionId: session.id,
        role: 'editor',
        item: rice,
        existingRecord: null,
        purchased: true,
        quantity: 1,
        paidUnitPriceCents: 1,
        paidTotalPriceCents: 1,
        storeOverrideId: null,
        storeOverrideNameSnapshot: null,
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });

    const result = await atStage(
      'finalizar sessão',
      ownerRepository.finalizeSession({
        actorUid: 'owner-a',
        actorDisplayName: 'Wallace',
        listId: 'list-a',
        listName: 'Compras agosto',
        sessionId: session.id,
        role: 'owner',
        resolution: 'create_new_list',
        pendingListName: 'Compras pendentes',
        hasPendingWrites: false,
      }),
    );
    expect(result.session).toMatchObject({
      status: 'completed',
      paidTotalCents: 1_200,
      purchasedItemCount: 1,
      pendingItemCount: 1,
      materializedItemCount: 1,
    });
    expect(result.pendingListId).not.toBeNull();

    const pendingListId = result.pendingListId;
    if (pendingListId === null) throw new Error('Lista de pendentes não foi criada.');
    const [sourceList, pendingList, pendingMember, pendingItems, prices, activity] = await atStage(
      'ler snapshots finalizados',
      Promise.all([
        getDoc(doc(firestore('owner-a'), 'lists/list-a')),
        getDoc(doc(firestore('owner-a'), `lists/${pendingListId}`)),
        getDoc(doc(firestore('owner-a'), `lists/${pendingListId}/members/owner-a`)),
        getDocs(collection(firestore('owner-a'), `lists/${pendingListId}/items`)),
        getDocs(collection(firestore('owner-a'), 'lists/list-a/priceRecords')),
        getDocs(
          collection(firestore('owner-a'), 'lists/list-a/activity').withConverter(
            listActivityConverter,
          ),
        ),
      ]),
    );
    expect(sourceList.data()).toMatchObject({
      status: 'completed',
      activePurchaseSessionId: null,
      completedItemCount: 1,
      paidTotalCents: 1_200,
      summaryMutationItemId: 'rice',
    });
    expect(pendingList.data()).toMatchObject({ name: 'Compras pendentes', ownerUid: 'owner-a' });
    expect(pendingMember.data()).toMatchObject({ uid: 'owner-a', role: 'owner' });
    expect(pendingItems.docs.map((entry) => entry.id)).toEqual(['milk']);
    expect(prices.docs[0]?.data()).toMatchObject({
      itemNameSnapshot: 'Arroz',
      storeNameSnapshot: 'Carrefour Sulacap',
      totalPriceCents: 1_200,
      recordedBy: 'editor-b',
    });
    expect(activity.docs.map((entry) => entry.data()['type']).sort()).toEqual([
      'purchase_completed',
      'purchase_started',
    ]);

    const retried = await atStage(
      'retomar idempotentemente',
      ownerRepository.finalizeSession({
        actorUid: 'owner-a',
        actorDisplayName: 'Wallace',
        listId: 'list-a',
        listName: 'Compras agosto',
        sessionId: session.id,
        role: 'owner',
        resolution: 'create_new_list',
        pendingListName: 'Compras pendentes',
        hasPendingWrites: false,
      }),
    );
    expect(retried.pendingListId).toBe(pendingListId);
    expect(
      (await getDocs(collection(firestore('owner-a'), 'lists/list-a/priceRecords'))).size,
    ).toBe(1);
    expect((await getDocs(collection(firestore('owner-a'), 'lists/list-a/activity'))).size).toBe(2);
  });

  it('serializes concurrent starts so exactly one active session wins', async () => {
    await seedSharedShoppingList();
    const ownerRepository = repository('owner-a');
    let stopSessionListener: () => void = () => undefined;
    const synchronizedActiveSession = new Promise<PurchaseSession>((resolve, reject) => {
      const timeout = setTimeout(() => {
        stopSessionListener();
        reject(new Error('A sessão ativa não foi confirmada pelo servidor.'));
      }, 5_000);
      stopSessionListener = ownerRepository.watchActiveSession('list-a', {
        next: (snapshot) => {
          if (snapshot.session === null || snapshot.fromCache || snapshot.hasPendingWrites) {
            return;
          }
          clearTimeout(timeout);
          stopSessionListener();
          resolve(snapshot.session);
        },
        error: (error) => {
          clearTimeout(timeout);
          stopSessionListener();
          reject(error instanceof Error ? error : new Error('Listener de sessão falhou.'));
        },
      });
    });
    const start = () =>
      ownerRepository.startSession({
        actorUid: 'owner-a',
        actorDisplayName: 'Owner',
        listId: 'list-a',
        listName: 'Compras agosto',
        role: 'owner',
        defaultStoreId: null,
        defaultStoreNameSnapshot: null,
      });

    const results = await Promise.allSettled([start(), start()]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);

    const [list, sessions] = await Promise.all([
      getDoc(doc(firestore('owner-a'), 'lists/list-a')),
      getDocs(collection(firestore('owner-a'), 'lists/list-a/purchaseSessions')),
    ]);
    expect(sessions.size).toBe(1);
    expect(list.data()?.['activePurchaseSessionId']).toBe(sessions.docs[0]?.id);
    await expect(synchronizedActiveSession).resolves.toMatchObject({
      id: sessions.docs[0]?.id,
      status: 'active',
    });
  });

  it('cancels atomically without deleting items or materializing history', async () => {
    await seedSharedShoppingList();
    const ownerRepository = repository('owner-a');
    const session = await ownerRepository.startSession({
      actorUid: 'owner-a',
      actorDisplayName: 'Owner',
      listId: 'list-a',
      listName: 'Compras agosto',
      role: 'owner',
      defaultStoreId: null,
      defaultStoreNameSnapshot: null,
    });

    await ownerRepository.cancelSession({
      actorUid: 'owner-a',
      listId: 'list-a',
      sessionId: session.id,
      role: 'owner',
    });

    const [list, storedSession, items, prices] = await Promise.all([
      getDoc(doc(firestore('owner-a'), 'lists/list-a')),
      getDoc(
        doc(firestore('owner-a'), `lists/list-a/purchaseSessions/${session.id}`).withConverter(
          purchaseSessionConverter,
        ),
      ),
      getDocs(collection(firestore('owner-a'), 'lists/list-a/items')),
      getDocs(collection(firestore('owner-a'), 'lists/list-a/priceRecords')),
    ]);
    expect(list.data()).toMatchObject({ status: 'active', activePurchaseSessionId: null });
    expect(storedSession.data()).toMatchObject({
      status: 'cancelled',
      cancelledBy: 'owner-a',
    });
    expect(items.size).toBe(2);
    expect(prices.empty).toBe(true);
  });

  it.each([
    ['keep_in_list', 'active'],
    ['complete_list', 'completed'],
  ] as const)(
    'applies pending resolution %s without deleting pending items',
    async (resolution, expectedStatus) => {
      await seedSharedShoppingList();
      const ownerRepository = repository('owner-a');
      const session = await ownerRepository.startSession({
        actorUid: 'owner-a',
        actorDisplayName: 'Owner',
        listId: 'list-a',
        listName: 'Compras agosto',
        role: 'owner',
        defaultStoreId: null,
        defaultStoreNameSnapshot: 'Feira livre',
      });
      const riceSnapshot = await getDoc(
        doc(firestore('owner-a'), 'lists/list-a/items/rice').withConverter(listItemConverter),
      );
      const rice = riceSnapshot.data();
      if (rice === undefined) throw new Error('Item de teste ausente.');
      await ownerRepository.updatePurchaseItem({
        actorUid: 'owner-a',
        listId: 'list-a',
        sessionId: session.id,
        role: 'owner',
        item: rice,
        existingRecord: null,
        purchased: true,
        quantity: 1,
        paidUnitPriceCents: 1_000,
        paidTotalPriceCents: 1_000,
        storeOverrideId: null,
        storeOverrideNameSnapshot: null,
      });

      const result = await ownerRepository.finalizeSession({
        actorUid: 'owner-a',
        actorDisplayName: 'Owner',
        listId: 'list-a',
        listName: 'Compras agosto',
        sessionId: session.id,
        role: 'owner',
        resolution,
        hasPendingWrites: false,
      });

      const [list, items] = await Promise.all([
        getDoc(doc(firestore('owner-a'), 'lists/list-a')),
        getDocs(collection(firestore('owner-a'), 'lists/list-a/items')),
      ]);
      expect(result.pendingListId).toBeNull();
      expect(result.session).toMatchObject({ purchasedItemCount: 1, pendingItemCount: 1 });
      expect(list.data()).toMatchObject({
        status: expectedStatus,
        activePurchaseSessionId: null,
        completedItemCount: 1,
        paidTotalCents: 1_000,
        summaryMutationItemId: 'rice',
      });
      expect(items.docs.map((entry) => entry.id).sort()).toEqual(['milk', 'rice']);
    },
  );

  it('resumes materialization and finalizes more than 500 purchased snapshots in bounded batches', async () => {
    await seedSharedShoppingList();
    const ownerRepository = repository('owner-a');
    const session = await ownerRepository.startSession({
      actorUid: 'owner-a',
      actorDisplayName: 'Owner',
      listId: 'list-a',
      listName: 'Compras agosto',
      role: 'owner',
      defaultStoreId: null,
      defaultStoreNameSnapshot: 'Feira livre',
    });

    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const admin = adminContext.firestore();
      const writes: Array<{ readonly path: string; readonly data: DocumentData }> = [];
      for (let index = 0; index < 501; index += 1) {
        const id = `bulk-${String(index).padStart(3, '0')}`;
        writes.push({
          path: `lists/list-a/items/${id}`,
          data: {
            ...itemData(id, `Produto ${index}`, 100),
            completed: true,
            completedAt: FIXED_TIME,
            completedBy: 'owner-a',
            paidUnitPriceCents: 100,
            paidTotalPriceCents: 100,
          },
        });
        writes.push({
          path: `lists/list-a/purchaseSessions/${session.id}/records/${id}`,
          data: {
            listId: 'list-a',
            purchaseSessionId: session.id,
            listItemId: id,
            productKey: `lineage:${id}`,
            catalogSource: null,
            catalogItemId: null,
            itemNameSnapshot: `Produto ${index}`,
            categoryNameSnapshot: 'Alimentos',
            quantity: 1,
            unit: { name: 'unidade', abbreviation: 'un.' },
            purchased: true,
            paidUnitPriceCents: 100,
            paidTotalPriceCents: 100,
            storeOverrideId: null,
            storeOverrideNameSnapshot: null,
            updatedBy: 'owner-a',
            createdAt: FIXED_TIME,
            updatedAt: FIXED_TIME,
          },
        });
      }
      for (let offset = 0; offset < writes.length; offset += 400) {
        const batch = writeBatch(admin);
        for (const write of writes.slice(offset, offset + 400)) {
          batch.set(doc(admin, write.path), write.data);
        }
        await batch.commit();
      }
      await updateDoc(doc(admin, 'lists/list-a'), {
        itemCount: 501,
        completedItemCount: 501,
      });
    });

    const sessionReference = doc(
      firestore('owner-a'),
      `lists/list-a/purchaseSessions/${session.id}`,
    );
    await updateDoc(sessionReference, {
      finalizationState: 'freezing',
      finalizationCommitId: 'resumable-commit',
      finalizationStartedAt: serverTimestamp(),
      pendingItemsResolution: 'keep_in_list',
      pendingListId: null,
      pendingListNameSnapshot: null,
      updatedAt: serverTimestamp(),
    });
    await expect(
      updateDoc(doc(firestore('editor-b'), 'lists/list-a/items/rice'), {
        notes: 'Tentativa durante congelamento',
        updatedBy: 'editor-b',
        updatedAt: serverTimestamp(),
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });

    const result = await ownerRepository.finalizeSession({
      actorUid: 'owner-a',
      actorDisplayName: 'Owner',
      listId: 'list-a',
      listName: 'Compras agosto',
      sessionId: session.id,
      role: 'owner',
      resolution: 'keep_in_list',
      hasPendingWrites: false,
    });
    const priceSnapshot = await getDocs(
      collection(firestore('owner-a'), 'lists/list-a/priceRecords').withConverter(
        priceRecordConverter,
      ),
    );
    const storedSession = await getDoc(sessionReference.withConverter(purchaseSessionConverter));
    expect(result.session.status).toBe('completed');
    expect(storedSession.data()?.materializedItemCount).toBe(501);
    expect(priceSnapshot.size).toBe(501);
  }, 60_000);
});
