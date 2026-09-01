import { readFileSync } from 'node:fs';

import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  setLogLevel,
  updateDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';

import type { ListCollectionSnapshot, PurgePhase } from '@/features/lists/application';
import { createDuplicationRequestHash } from '@/features/lists/domain';

import { FirestoreListRepository } from './firestoreListRepository';

const PROJECT_ID = process.env.GCLOUD_PROJECT ?? 'shoplist-local';
const RULES = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');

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

function repository(uid: string): FirestoreListRepository {
  return new FirestoreListRepository(firestore(uid), uid);
}

async function createShoppingList(ownerUid = 'owner-a') {
  return repository(ownerUid).createList({
    actorUid: ownerUid,
    name: 'Compras Agosto 2026',
    type: 'shopping',
    description: null,
    categoryId: null,
    categoryNameSnapshot: null,
    budgetCents: 70_000,
    sortMode: 'category',
    completedItemsBehavior: 'move_to_bottom',
  });
}

async function createItem(
  ownerUid: string,
  listId: string,
  itemId: string,
  name: string,
  recurring: { type: 'monthly'; interval: number } | null = null,
): Promise<void> {
  await setDoc(doc(firestore(ownerUid), `lists/${listId}/items/${itemId}`), {
    listId,
    productKey: `lineage:${itemId}`,
    catalogSource: null,
    catalogItemId: null,
    name,
    normalizedName: name.toLocaleLowerCase('pt-BR'),
    recurring,
    completed: false,
    completedAt: null,
    completedBy: null,
    deletedAt: null,
    createdBy: ownerUid,
    createdAt: serverTimestamp(),
    updatedBy: ownerUid,
    updatedAt: serverTimestamp(),
  });
}

async function addMember(
  ownerUid: string,
  listId: string,
  memberUid: string,
  role: 'editor' | 'viewer',
): Promise<void> {
  await setDoc(doc(firestore(ownerUid), `lists/${listId}/members/${memberUid}`), {
    uid: memberUid,
    role,
    joinedAt: serverTimestamp(),
    invitedBy: ownerUid,
    displayNameSnapshot: memberUid,
    photoURLSnapshot: null,
  });
}

function waitForAccessibleLists(
  source: FirestoreListRepository,
  actorUid: string,
): Promise<ListCollectionSnapshot> {
  return new Promise((resolve, reject) => {
    let unsubscribe: () => void = () => undefined;
    const timeout = setTimeout(() => {
      unsubscribe();
      reject(new Error('A subscription de listas não respondeu a tempo.'));
    }, 8_000);
    unsubscribe = source.watchAccessibleLists(
      { actorUid, pageSize: 25 },
      {
        next: (snapshot) => {
          if (snapshot.lists.length === 0) return;
          clearTimeout(timeout);
          unsubscribe();
          resolve(snapshot);
        },
        error: (error) => {
          clearTimeout(timeout);
          unsubscribe();
          reject(error instanceof Error ? error : new Error('Falha na subscription.'));
        },
      },
    );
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

describe('FirestoreListRepository', () => {
  it('creates list and owner membership atomically, then discovers it by membership', async () => {
    const ownerRepository = repository('owner-a');
    const list = await createShoppingList();

    const [storedList, ownerMember, discovered] = await Promise.all([
      getDoc(doc(firestore('owner-a'), `lists/${list.id}`)),
      getDoc(doc(firestore('owner-a'), `lists/${list.id}/members/owner-a`)),
      waitForAccessibleLists(ownerRepository, 'owner-a'),
    ]);

    expect(storedList.data()).toMatchObject({
      ownerUid: 'owner-a',
      activePurchaseSessionId: null,
      deletedAt: null,
    });
    expect(ownerMember.data()).toMatchObject({ uid: 'owner-a', role: 'owner' });
    expect(discovered.lists).toHaveLength(1);
    expect(discovered.lists[0]).toMatchObject({ id: list.id, currentUserRole: 'owner' });
  });

  it('enforces owner mutations and persists personal list categories', async () => {
    const list = await createShoppingList();
    await addMember('owner-a', list.id, 'editor-b', 'editor');

    await expect(
      repository('editor-b').changeListStatus({
        actorUid: 'editor-b',
        listId: list.id,
        status: 'archived',
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });

    const ownerRepository = repository('owner-a');
    const first = await ownerRepository.createListCategory({ actorUid: 'owner-a', name: 'Casa' });
    const second = await ownerRepository.createListCategory({
      actorUid: 'owner-a',
      name: 'Família',
    });
    await ownerRepository.reorderListCategories({
      actorUid: 'owner-a',
      orderedCategoryIds: [second.id, first.id],
    });
    await ownerRepository.updateListCategory({
      actorUid: 'owner-a',
      categoryId: first.id,
      name: 'Apartamento',
      archived: true,
    });

    const [firstStored, secondStored] = await Promise.all([
      getDoc(doc(firestore('owner-a'), `users/owner-a/categories/${first.id}`)),
      getDoc(doc(firestore('owner-a'), `users/owner-a/categories/${second.id}`)),
    ]);
    expect(firstStored.data()).toMatchObject({ name: 'Apartamento', archived: true, sortOrder: 1 });
    expect(secondStored.data()).toMatchObject({ name: 'Família', sortOrder: 0 });
  });

  it('creates editable list metadata and item snapshots from a global template', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      await setDoc(doc(adminContext.firestore(), 'globalTemplates/monthly-shopping'), {
        name: 'Compras do mês',
        description: 'Configuração inicial de compras.',
        listType: 'shopping',
        suggestedSortMode: 'category',
        items: [
          {
            name: 'Arroz',
            categoryId: 'food',
            categoryNameSnapshot: 'Alimentos',
            quantity: 2,
            recurring: { type: 'monthly', interval: 1 },
          },
        ],
      });
    });

    const ownerRepository = repository('owner-a');
    await expect(ownerRepository.listTemplates('owner-a')).resolves.toEqual([
      expect.objectContaining({ id: 'monthly-shopping', listType: 'shopping' }),
    ]);
    const list = await ownerRepository.createListFromTemplate({
      actorUid: 'owner-a',
      templateId: 'monthly-shopping',
      name: 'Nome editado pelo usuário',
      type: 'shopping',
      description: 'Descrição também editável.',
      categoryId: null,
      categoryNameSnapshot: null,
      budgetCents: null,
      sortMode: 'alphabetical',
      completedItemsBehavior: 'keep_position',
    });

    const items = await getDocs(collection(firestore('owner-a'), `lists/${list.id}/items`));
    expect(list).toMatchObject({
      name: 'Nome editado pelo usuário',
      type: 'shopping',
      sortMode: 'alphabetical',
    });
    expect(items.size).toBe(1);
    expect(items.docs[0]?.data()).toMatchObject({
      listId: list.id,
      name: 'Arroz',
      catalogSource: null,
      catalogItemId: null,
      categoryNameSnapshot: 'Alimentos',
      quantity: 2,
      completed: false,
      completedAt: null,
      completedBy: null,
      deletedAt: null,
    });
    expect(items.docs[0]?.data().productKey).toMatch(/^lineage:/);
  });

  it('migrates list category references before tombstoning the category', async () => {
    const ownerRepository = repository('owner-a');
    const source = await ownerRepository.createListCategory({
      actorUid: 'owner-a',
      name: 'Casa antiga',
    });
    const replacement = await ownerRepository.createListCategory({
      actorUid: 'owner-a',
      name: 'Casa nova',
    });
    const list = await ownerRepository.createList({
      actorUid: 'owner-a',
      name: 'Reforma',
      type: 'home',
      description: null,
      categoryId: source.id,
      categoryNameSnapshot: source.name,
      budgetCents: null,
      sortMode: 'category',
      completedItemsBehavior: 'keep_position',
    });
    const progress: number[] = [];

    await ownerRepository.removePersonalCategory(
      {
        actorUid: 'owner-a',
        categoryId: source.id,
        replacementCategoryId: replacement.id,
      },
      (entry) => progress.push(entry.migratedReferences),
    );

    const [storedList, storedSource] = await Promise.all([
      getDoc(doc(firestore('owner-a'), `lists/${list.id}`)),
      getDoc(doc(firestore('owner-a'), `users/owner-a/categories/${source.id}`)),
    ]);
    expect(storedList.data()).toMatchObject({
      categoryId: replacement.id,
      categoryNameSnapshot: replacement.name,
    });
    expect(storedSource.data()).toMatchObject({ archived: true });
    expect(storedSource.data()?.deletedAt).toBeDefined();
    expect(progress).toContain(1);
  });

  it('duplicates selected items and copies only editor/viewer memberships by opt-in', async () => {
    const source = await createShoppingList();
    await Promise.all([
      createItem('owner-a', source.id, 'rice', 'Arroz', { type: 'monthly', interval: 1 }),
      createItem('owner-a', source.id, 'oil', 'Azeite'),
      addMember('owner-a', source.id, 'editor-b', 'editor'),
    ]);

    const duplicated = await repository('owner-a').duplicateList({
      actorUid: 'owner-a',
      operationId: '11111111-1111-4111-8111-111111111111',
      sourceListId: source.id,
      newName: 'Compras Setembro 2026',
      selectedItemIds: ['rice'],
      copyMembers: true,
    });

    const [rice, oil, copiedEditor] = await Promise.all([
      getDoc(doc(firestore('owner-a'), `lists/${duplicated.id}/items/rice`)),
      getDoc(doc(firestore('owner-a'), `lists/${duplicated.id}/items/oil`)),
      getDoc(doc(firestore('owner-a'), `lists/${duplicated.id}/members/editor-b`)),
    ]);
    expect(duplicated).toMatchObject({
      ownerUid: 'owner-a',
      status: 'active',
      activePurchaseSessionId: null,
    });
    expect(rice.data()).toMatchObject({
      productKey: 'lineage:rice',
      completed: false,
      completedAt: null,
      paidTotalPriceCents: null,
    });
    expect(oil.exists()).toBe(false);
    expect(copiedEditor.data()).toMatchObject({ role: 'editor', invitedBy: 'owner-a' });

    await repository('owner-a').softDeleteList({
      actorUid: 'owner-a',
      listId: duplicated.id,
    });
    await repository('owner-a').purgeList({ actorUid: 'owner-a', listId: duplicated.id });
    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      expect(
        (
          await getDoc(
            doc(adminContext.firestore(), `users/owner-a/listDuplications/${duplicated.id}`),
          )
        ).exists(),
      ).toBe(false);
    });
  });

  it('resumes a checkpoint between duplication batches and reuses the operation result', async () => {
    const source = await createShoppingList();
    const selectedItemIds = Array.from(
      { length: 451 },
      (_, index) => `item-${index.toString().padStart(3, '0')}`,
    );
    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const batch = writeBatch(adminContext.firestore());
      for (const itemId of selectedItemIds) {
        batch.set(doc(adminContext.firestore(), `lists/${source.id}/items/${itemId}`), {
          listId: source.id,
          productKey: `lineage:${itemId}`,
          catalogSource: null,
          catalogItemId: null,
          name: `Item ${itemId}`,
          normalizedName: `item ${itemId}`,
          estimatedUnitPriceCents: 100,
          estimatedTotalPriceCents: 100,
          completed: false,
          completedAt: null,
          completedBy: null,
          deletedAt: null,
          createdBy: 'owner-a',
          createdAt: serverTimestamp(),
          updatedBy: 'owner-a',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    });

    const command = {
      actorUid: 'owner-a',
      operationId: '22222222-2222-4222-8222-222222222222',
      sourceListId: source.id,
      newName: 'Compras em lotes',
      selectedItemIds,
      copyMembers: false,
    } as const;
    const first = await repository('owner-a').duplicateList(command);
    expect(first.id).toBe(command.operationId);
    const requestHash = await createDuplicationRequestHash(command);

    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const admin = adminContext.firestore();
      await Promise.all([
        updateDoc(doc(admin, `lists/${command.operationId}`), {
          duplicationOperationId: command.operationId,
          duplicationRequestHash: requestHash,
          duplicationSourceListId: command.sourceListId,
          duplicationState: 'copying',
          duplicationExpectedItemCount: 451,
          duplicationItemsCopied: 450,
          duplicationExpectedMemberCount: 0,
          duplicationMembersCopied: 0,
          itemCount: 450,
          estimatedTotalCents: 45_000,
          updatedAt: serverTimestamp(),
        }),
        updateDoc(doc(admin, `users/owner-a/listDuplications/${command.operationId}`), {
          state: 'copying',
          updatedAt: serverTimestamp(),
        }),
        deleteDoc(doc(admin, `lists/${command.operationId}/items/${selectedItemIds.at(-1) ?? ''}`)),
      ]);
    });

    const resumed = await repository('owner-a').duplicateList(command);
    const repeated = await repository('owner-a').duplicateList(command);
    const [storedList, storedItems, operation] = await Promise.all([
      getDoc(doc(firestore('owner-a'), `lists/${command.operationId}`)),
      getDocs(collection(firestore('owner-a'), `lists/${command.operationId}/items`)),
      getDoc(doc(firestore('owner-a'), `users/owner-a/listDuplications/${command.operationId}`)),
    ]);

    expect(resumed.id).toBe(command.operationId);
    expect(repeated.id).toBe(command.operationId);
    expect(storedItems.size).toBe(451);
    expect(storedList.data()).toMatchObject({
      itemCount: 451,
      estimatedTotalCents: 45_100,
    });
    expect(storedList.data()).not.toHaveProperty('duplicationState');
    expect(operation.data()).toMatchObject({ state: 'ready', targetListId: command.operationId });
    await expect(
      repository('owner-a').duplicateList({ ...command, newName: 'Outra operação' }),
    ).rejects.toThrow('já pertence a outra operação');
  }, 40_000);

  it('soft deletes, restores and permanently purges subcollections before list and owner', async () => {
    const ownerRepository = repository('owner-a');
    const list = await createShoppingList();
    await Promise.all([
      createItem('owner-a', list.id, 'rice', 'Arroz'),
      addMember('owner-a', list.id, 'viewer-b', 'viewer'),
    ]);
    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const admin = adminContext.firestore();
      await Promise.all([
        setDoc(doc(admin, `lists/${list.id}/purchaseSessions/session-old`), {
          status: 'completed',
        }),
        setDoc(doc(admin, `lists/${list.id}/purchaseSessions/session-old/records/rice`), {
          snapshot: true,
        }),
        setDoc(doc(admin, `lists/${list.id}/priceRecords/session-old_rice`), {
          snapshot: true,
        }),
        setDoc(doc(admin, `lists/${list.id}/activity/activity-old`), {
          snapshot: true,
        }),
      ]);
    });

    await ownerRepository.softDeleteList({ actorUid: 'owner-a', listId: list.id });
    expect(
      (await getDoc(doc(firestore('owner-a'), `lists/${list.id}`))).data()?.deletedAt,
    ).toBeDefined();
    await ownerRepository.restoreList({ actorUid: 'owner-a', listId: list.id });
    expect(
      (await getDoc(doc(firestore('owner-a'), `lists/${list.id}`))).data()?.deletedAt,
    ).toBeNull();
    await ownerRepository.softDeleteList({ actorUid: 'owner-a', listId: list.id });

    const progress: PurgePhase[] = [];
    await ownerRepository.purgeList({ actorUid: 'owner-a', listId: list.id }, (entry) =>
      progress.push(entry.phase),
    );

    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const admin = adminContext.firestore();
      expect((await getDoc(doc(admin, `lists/${list.id}`))).exists()).toBe(false);
      expect((await getDoc(doc(admin, `lists/${list.id}/members/owner-a`))).exists()).toBe(false);
      expect((await getDoc(doc(admin, `lists/${list.id}/items/rice`))).exists()).toBe(false);
      expect(
        (
          await getDoc(doc(admin, `lists/${list.id}/purchaseSessions/session-old/records/rice`))
        ).exists(),
      ).toBe(false);
      expect(
        (await getDoc(doc(admin, `lists/${list.id}/purchaseSessions/session-old`))).exists(),
      ).toBe(false);
      expect(
        (await getDoc(doc(admin, `lists/${list.id}/priceRecords/session-old_rice`))).exists(),
      ).toBe(false);
      expect((await getDoc(doc(admin, `lists/${list.id}/activity/activity-old`))).exists()).toBe(
        false,
      );
    });
    expect(progress).toContain('items');
    expect(progress).toContain('purchase_session_records');
    expect(progress).toContain('purchase_sessions');
    expect(progress.at(-1)).toBe('list');
  });

  it('blocks account deletion only while an owned list is actually shared', async () => {
    const ownerRepository = repository('owner-a');
    const list = await createShoppingList();
    await expect(ownerRepository.check('owner-a')).resolves.toEqual({
      eligible: true,
      blockers: [],
    });

    await addMember('owner-a', list.id, 'viewer-b', 'viewer');
    await expect(ownerRepository.check('owner-a')).resolves.toEqual({
      eligible: false,
      blockers: [{ code: 'owned_shared_lists', count: 1 }],
    });

    await deleteDoc(doc(firestore('owner-a'), `lists/${list.id}/members/viewer-b`));
    await expect(ownerRepository.check('owner-a')).resolves.toEqual({
      eligible: true,
      blockers: [],
    });
  });
});
