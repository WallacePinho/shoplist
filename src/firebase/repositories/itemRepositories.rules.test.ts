import { readFileSync } from 'node:fs';

import {
  assertFails,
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
  setDoc,
  setLogLevel,
  Timestamp,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';

import {
  listItemSummarySnapshot,
  type ItemRepositoryObserver,
  type ListItemsSnapshot,
} from '@/features/items/application';
import { prepareCatalogItemContent } from '@/features/catalog/application';
import type { ListItemEditableFields, NewListItemContent } from '@/features/items/domain';

import { listActivityConverter } from '../converters';

import { FirestoreItemReferenceRepository } from './firestoreItemReferenceRepository';
import {
  FirestoreItemAuthorizationError,
  FirestoreItemConsistencyError,
  FirestoreItemRepository,
} from './firestoreItemRepository';
import { FirestorePersonalCatalogRepository } from './personalCatalogRepository';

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

function itemRepository(uid: string): FirestoreItemRepository {
  return new FirestoreItemRepository(firestore(uid), uid, uid);
}

function referenceRepository(uid: string): FirestoreItemReferenceRepository {
  return new FirestoreItemReferenceRepository(firestore(uid), uid);
}

function listDocument(ownerUid: string): DocumentData {
  return {
    name: 'Compras da semana',
    normalizedName: 'compras da semana',
    type: 'shopping',
    ownerUid,
    status: 'active',
    sortMode: 'manual',
    completedItemsBehavior: 'move_to_bottom',
    activePurchaseSessionId: null,
    deletedAt: null,
    itemCount: 0,
    completedItemCount: 0,
    estimatedTotalCents: 0,
    paidTotalCents: 0,
    summaryMutationItemId: null,
    createdBy: ownerUid,
    createdAt: FIXED_TIME,
    updatedBy: ownerUid,
    updatedAt: FIXED_TIME,
  };
}

function memberDocument(uid: string, role: 'owner' | 'editor' | 'viewer'): DocumentData {
  return {
    uid,
    role,
    joinedAt: FIXED_TIME,
    invitedBy: role === 'owner' ? null : 'owner-a',
    displayNameSnapshot: uid,
    photoURLSnapshot: null,
  };
}

async function seedList(): Promise<void> {
  await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
    const adminDb = adminContext.firestore() as unknown as Firestore;
    await Promise.all([
      setDoc(doc(adminDb, 'lists/list-a'), listDocument('owner-a')),
      setDoc(doc(adminDb, 'lists/list-a/members/owner-a'), memberDocument('owner-a', 'owner')),
      setDoc(doc(adminDb, 'lists/list-a/members/editor-b'), memberDocument('editor-b', 'editor')),
      setDoc(doc(adminDb, 'lists/list-a/members/viewer-c'), memberDocument('viewer-c', 'viewer')),
    ]);
  });
}

function itemFields(overrides: Partial<ListItemEditableFields> = {}): ListItemEditableFields {
  return {
    name: 'Café especial',
    normalizedName: 'cafe especial',
    categoryId: 'pantry',
    categoryNameSnapshot: 'Despensa',
    quantity: 1.5,
    unit: { id: null, name: 'pacote', abbreviation: 'pct' },
    notes: 'Torra média',
    priority: 'high',
    tags: ['Café da manhã'],
    estimatedUnitPriceCents: 2_500,
    estimatedTotalPriceCents: 3_750,
    paidUnitPriceCents: null,
    paidTotalPriceCents: null,
    storeOverrideId: 'market',
    storeNameSnapshot: 'Mercado local',
    targetPerson: null,
    links: [{ id: 'offer', label: 'Oferta', url: 'https://example.com/cafe' }],
    recurring: { type: 'monthly', interval: 1 },
    wishlistStatus: null,
    sortOrder: 1_024,
    ...overrides,
  };
}

function globalItemContent(
  catalogItemId: string,
  overrides: Partial<ListItemEditableFields> = {},
): NewListItemContent {
  return {
    ...itemFields(overrides),
    productKey: `global:${catalogItemId}`,
    catalogSource: 'global',
    catalogItemId,
  };
}

function waitForItems(
  repository: FirestoreItemRepository,
  includeDeleted: boolean,
  predicate: (snapshot: ListItemsSnapshot) => boolean,
): Promise<ListItemsSnapshot> {
  return new Promise((resolve, reject) => {
    let unsubscribe: () => void = () => undefined;
    const timeout = setTimeout(() => {
      unsubscribe();
      reject(new Error('A subscription de itens não respondeu a tempo.'));
    }, 8_000);
    const observer: ItemRepositoryObserver<ListItemsSnapshot> = {
      next: (snapshot) => {
        if (!predicate(snapshot)) return;
        clearTimeout(timeout);
        queueMicrotask(unsubscribe);
        resolve(snapshot);
      },
      error: (error) => {
        clearTimeout(timeout);
        queueMicrotask(unsubscribe);
        reject(error instanceof Error ? error : new Error('Falha na subscription de itens.'));
      },
    };
    unsubscribe = repository.watchItems({ listId: 'list-a', includeDeleted }, observer);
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
  await seedList();
});

afterAll(async () => {
  await testEnvironment.cleanup();
});

describe('FirestoreItemRepository under Security Rules', () => {
  it('persists all snapshot fields, watches metadata and audits completion', async () => {
    const repository = itemRepository('editor-b');
    const created = await repository.createItem({
      actorUid: 'editor-b',
      listId: 'list-a',
      content: globalItemContent('coffee'),
    });

    expect(created).toMatchObject({
      listId: 'list-a',
      productKey: 'global:coffee',
      catalogSource: 'global',
      catalogItemId: 'coffee',
      quantity: 1.5,
      estimatedUnitPriceCents: 2_500,
      estimatedTotalPriceCents: 3_750,
      paidUnitPriceCents: null,
      completed: false,
      deletedAt: null,
    });
    const watched = await waitForItems(repository, false, (snapshot) =>
      snapshot.items.some((item) => item.id === created.id),
    );
    expect(watched.items).toEqual([
      expect.objectContaining({ id: created.id, tags: ['Café da manhã'] }),
    ]);
    expect(typeof watched.fromCache).toBe('boolean');
    expect(typeof watched.hasPendingWrites).toBe('boolean');
    expect((await getDoc(doc(firestore('editor-b'), 'lists/list-a'))).data()).toMatchObject({
      itemCount: 1,
      completedItemCount: 0,
      estimatedTotalCents: 3_750,
      paidTotalCents: 0,
    });

    await repository.updateItem({
      actorUid: 'editor-b',
      listId: 'list-a',
      itemId: created.id,
      itemNameSnapshot: created.name,
      previousSummary: listItemSummarySnapshot(created),
      changes: itemFields({
        name: 'Café pago',
        normalizedName: 'valor ignorado e recalculado',
        paidUnitPriceCents: 2_300,
        paidTotalPriceCents: 3_450,
      }),
    });
    await repository.setCompletion({
      actorUid: 'editor-b',
      listId: 'list-a',
      itemId: created.id,
      itemNameSnapshot: 'Café pago',
      previousSummary: listItemSummarySnapshot({
        ...created,
        paidTotalPriceCents: 3_450,
      }),
      completed: true,
    });

    const stored = await getDoc(doc(firestore('editor-b'), `lists/list-a/items/${created.id}`));
    expect(stored.data()).toMatchObject({
      name: 'Café pago',
      normalizedName: 'cafe pago',
      paidUnitPriceCents: 2_300,
      paidTotalPriceCents: 3_450,
      completed: true,
      completedBy: 'editor-b',
      updatedBy: 'editor-b',
    });
    expect(stored.data()?.completedAt).toBeInstanceOf(Timestamp);
    expect((await getDoc(doc(firestore('editor-b'), 'lists/list-a'))).data()).toMatchObject({
      itemCount: 1,
      completedItemCount: 1,
      estimatedTotalCents: 3_750,
      paidTotalCents: 3_450,
    });
    expect(
      (
        await getDocs(
          collection(firestore('editor-b'), 'lists/list-a/activity').withConverter(
            listActivityConverter,
          ),
        )
      ).docs
        .map((entry) => entry.data().type)
        .sort(),
    ).toEqual(['item_added', 'item_completed', 'item_updated']);

    await repository.setCompletion({
      actorUid: 'editor-b',
      listId: 'list-a',
      itemId: created.id,
      itemNameSnapshot: 'Café pago',
      previousSummary: {
        ...listItemSummarySnapshot({ ...created, paidTotalPriceCents: 3_450 }),
        completed: true,
      },
      completed: false,
    });
    expect(
      (
        await getDocs(
          collection(firestore('editor-b'), 'lists/list-a/activity').withConverter(
            listActivityConverter,
          ),
        )
      ).docs
        .map((entry) => entry.data().type)
        .sort(),
    ).toEqual(['item_added', 'item_completed', 'item_reopened', 'item_updated']);
  });

  it('reorders accessibly and exposes soft-delete, restore and owner-only purge', async () => {
    const editor = itemRepository('editor-b');
    const [first, second] = await Promise.all([
      editor.createItem({
        actorUid: 'editor-b',
        listId: 'list-a',
        content: globalItemContent('coffee'),
      }),
      editor.createItem({
        actorUid: 'editor-b',
        listId: 'list-a',
        content: globalItemContent('tea', { name: 'Chá', normalizedName: 'cha', sortOrder: 2_048 }),
      }),
    ]);
    await editor.reorderItems({
      actorUid: 'editor-b',
      listId: 'list-a',
      positions: [
        { itemId: second.id, sortOrder: 1_024 },
        { itemId: first.id, sortOrder: 2_048 },
      ],
    });
    expect(
      (await getDoc(doc(firestore('editor-b'), `lists/list-a/items/${second.id}`))).data()
        ?.sortOrder,
    ).toBe(1_024);

    await editor.softDeleteItem({
      actorUid: 'editor-b',
      listId: 'list-a',
      itemId: first.id,
      itemNameSnapshot: first.name,
      previousSummary: listItemSummarySnapshot(first),
    });
    expect((await getDoc(doc(firestore('editor-b'), 'lists/list-a'))).data()).toMatchObject({
      itemCount: 1,
      completedItemCount: 0,
      estimatedTotalCents: 3_750,
    });
    const activeOnly = await waitForItems(editor, false, (snapshot) => snapshot.items.length === 1);
    expect(activeOnly.items.map((item) => item.id)).toEqual([second.id]);
    const withTrash = await waitForItems(editor, true, (snapshot) =>
      snapshot.items.some((item) => item.deletedAt != null),
    );
    expect(withTrash.items.find((item) => item.id === first.id)?.deletedAt).not.toBeNull();
    await expect(
      editor.purgeItem({
        actorUid: 'editor-b',
        listId: 'list-a',
        itemId: first.id,
        itemNameSnapshot: first.name,
        previousSummary: { ...listItemSummarySnapshot(first), deleted: true },
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });

    await editor.restoreItem({
      actorUid: 'editor-b',
      listId: 'list-a',
      itemId: first.id,
      itemNameSnapshot: first.name,
      previousSummary: { ...listItemSummarySnapshot(first), deleted: true },
    });
    expect((await getDoc(doc(firestore('editor-b'), 'lists/list-a'))).data()).toMatchObject({
      itemCount: 2,
      completedItemCount: 0,
      estimatedTotalCents: 7_500,
    });
    expect(
      (await getDoc(doc(firestore('editor-b'), `lists/list-a/items/${first.id}`))).data()
        ?.deletedAt,
    ).toBeNull();
    const owner = itemRepository('owner-a');
    await owner.softDeleteItem({
      actorUid: 'owner-a',
      listId: 'list-a',
      itemId: first.id,
      itemNameSnapshot: first.name,
      previousSummary: listItemSummarySnapshot(first),
    });
    await owner.purgeItem({
      actorUid: 'owner-a',
      listId: 'list-a',
      itemId: first.id,
      itemNameSnapshot: first.name,
      previousSummary: { ...listItemSummarySnapshot(first), deleted: true },
    });
    expect((await getDoc(doc(firestore('owner-a'), 'lists/list-a'))).data()).toMatchObject({
      itemCount: 1,
      completedItemCount: 0,
      estimatedTotalCents: 3_750,
    });
    expect(
      (await getDoc(doc(firestore('owner-a'), `lists/list-a/items/${first.id}`))).exists(),
    ).toBe(false);
    const activities = (
      await getDocs(
        collection(firestore('owner-a'), 'lists/list-a/activity').withConverter(
          listActivityConverter,
        ),
      )
    ).docs.map((entry) => entry.data());
    expect(activities.map((entry) => entry.type).sort()).toEqual([
      'item_added',
      'item_added',
      'item_deleted',
      'item_deleted',
      'item_restored',
    ]);
    expect(activities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          actorUid: 'editor-b',
          actorNameSnapshot: 'editor-b',
          itemId: first.id,
          itemNameSnapshot: first.name,
        }),
      ]),
    );
  });

  it('rejects viewers, mismatched actors and inconsistent product identities', async () => {
    await expect(
      itemRepository('viewer-c').createItem({
        actorUid: 'viewer-c',
        listId: 'list-a',
        content: globalItemContent('coffee'),
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(
      itemRepository('editor-b').createItem({
        actorUid: 'another-user',
        listId: 'list-a',
        content: globalItemContent('coffee'),
      }),
    ).rejects.toBeInstanceOf(FirestoreItemAuthorizationError);
    await expect(
      itemRepository('editor-b').createItem({
        actorUid: 'editor-b',
        listId: 'list-a',
        content: {
          ...globalItemContent('coffee'),
          productKey: 'global:another-product',
        },
      }),
    ).rejects.toBeInstanceOf(FirestoreItemConsistencyError);

    const personal = await itemRepository('editor-b').createItem({
      actorUid: 'editor-b',
      listId: 'list-a',
      content: {
        ...globalItemContent('my-coffee'),
        productKey: 'personal:editor-b:my-coffee',
        catalogSource: 'personal',
      },
    });
    expect(personal.productKey).toBe('personal:editor-b:my-coffee');

    await assertFails(
      setDoc(doc(firestore('editor-b'), 'lists/list-a/items/malicious-mismatch'), {
        ...itemFields(),
        productKey: 'global:another-product',
        catalogSource: 'global',
        catalogItemId: 'coffee',
        listId: 'list-a',
        completed: false,
        completedAt: null,
        completedBy: null,
        deletedAt: null,
        createdBy: 'editor-b',
        createdAt: serverTimestamp(),
        updatedBy: 'editor-b',
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('FirestoreItemReferenceRepository under Security Rules', () => {
  it('manages item categories and migrates catalog/list snapshots before tombstoning', async () => {
    const repository = referenceRepository('owner-a');
    const source = await repository.createItemCategory({
      actorUid: 'owner-a',
      name: 'Despensa',
    });
    const replacement = await repository.createItemCategory({
      actorUid: 'owner-a',
      name: 'Alimentos especiais',
    });
    expect(source).toMatchObject({
      kind: 'item',
      source: 'personal',
      ownerUid: 'owner-a',
      normalizedName: 'despensa',
      sortOrder: 1,
    });
    expect(replacement.sortOrder).toBe(2);

    const personalCatalog = new FirestorePersonalCatalogRepository(firestore('owner-a'), 'owner-a');
    const catalogItem = await personalCatalog.createItem({
      actorUid: 'owner-a',
      ...prepareCatalogItemContent({
        name: 'Aveia',
        categoryId: source.id,
        defaultUnit: null,
        aliases: [],
        tags: [],
        basedOnGlobalItemId: null,
        favorite: false,
      }),
    });
    const listItem = await itemRepository('owner-a').createItem({
      actorUid: 'owner-a',
      listId: 'list-a',
      content: globalItemContent('oats', {
        name: 'Aveia',
        normalizedName: 'aveia',
        categoryId: source.id,
        categoryNameSnapshot: source.name,
      }),
    });

    await repository.updateItemCategory({
      actorUid: 'owner-a',
      categoryId: source.id,
      name: 'Despensa seca',
    });
    expect(
      (await getDoc(doc(firestore('owner-a'), `lists/list-a/items/${listItem.id}`))).data(),
    ).toMatchObject({ categoryId: source.id, categoryNameSnapshot: 'Despensa seca' });

    await repository.reorderItemCategories({
      actorUid: 'owner-a',
      orderedCategoryIds: [replacement.id, source.id],
    });
    expect(
      (await getDoc(doc(firestore('owner-a'), `users/owner-a/categories/${replacement.id}`))).data()
        ?.sortOrder,
    ).toBe(1_024);

    const progress: string[] = [];
    await repository.removeItemCategory(
      {
        actorUid: 'owner-a',
        categoryId: source.id,
        replacementCategoryId: replacement.id,
      },
      (current) => progress.push(current.phase),
    );

    expect(await personalCatalog.getItem('owner-a', catalogItem.id)).toMatchObject({
      categoryId: replacement.id,
    });
    expect(
      (await getDoc(doc(firestore('owner-a'), `lists/list-a/items/${listItem.id}`))).data(),
    ).toMatchObject({
      categoryId: replacement.id,
      categoryNameSnapshot: replacement.name,
      updatedBy: 'owner-a',
    });
    const removedCategory = await getDoc(
      doc(firestore('owner-a'), `users/owner-a/categories/${source.id}`),
    );
    expect(removedCategory.data()).toMatchObject({ archived: true });
    expect(removedCategory.data()?.deletedAt).toBeInstanceOf(Timestamp);
    expect(progress).toEqual(expect.arrayContaining(['personal_catalog', 'items', 'category']));

    await repository.removeItemCategory({
      actorUid: 'owner-a',
      categoryId: source.id,
      replacementCategoryId: replacement.id,
    });
  });

  it('creates, renames, archives, soft-deletes and restores private units and tags', async () => {
    const repository = referenceRepository('owner-a');
    const unit = await repository.createUnit({
      actorUid: 'owner-a',
      name: 'Caixa grande',
      abbreviation: 'cx',
    });
    const tag = await repository.createTag({ actorUid: 'owner-a', name: 'Muito Útil' });
    expect(unit).toMatchObject({
      ownerUid: 'owner-a',
      normalizedName: 'caixa grande',
      isCustom: true,
      archived: false,
      deletedAt: null,
    });
    expect(tag).toMatchObject({
      ownerUid: 'owner-a',
      normalizedName: 'muito util',
      archived: false,
      deletedAt: null,
    });

    await repository.updateUnit({
      actorUid: 'owner-a',
      unitId: unit.id,
      name: 'Engradado',
      abbreviation: 'eng',
    });
    await repository.setUnitArchived({
      actorUid: 'owner-a',
      unitId: unit.id,
      archived: true,
    });
    await repository.softDeleteUnit({ actorUid: 'owner-a', unitId: unit.id });
    const deletedUnit = await getDoc(doc(firestore('owner-a'), `users/owner-a/units/${unit.id}`));
    expect(deletedUnit.data()).toMatchObject({
      name: 'Engradado',
      normalizedName: 'engradado',
      abbreviation: 'eng',
      archived: true,
    });
    expect(deletedUnit.data()?.deletedAt).toBeInstanceOf(Timestamp);
    await repository.restoreUnit({ actorUid: 'owner-a', unitId: unit.id });

    await repository.updateTag({ actorUid: 'owner-a', tagId: tag.id, name: 'Urgente' });
    await repository.setTagArchived({ actorUid: 'owner-a', tagId: tag.id, archived: true });
    await repository.softDeleteTag({ actorUid: 'owner-a', tagId: tag.id });
    expect(
      (await getDoc(doc(firestore('owner-a'), `users/owner-a/tags/${tag.id}`))).data(),
    ).toMatchObject({ name: 'Urgente', normalizedName: 'urgente', archived: true });
    await repository.restoreTag({ actorUid: 'owner-a', tagId: tag.id });

    const [restoredUnit, restoredTag] = await Promise.all([
      getDoc(doc(firestore('owner-a'), `users/owner-a/units/${unit.id}`)),
      getDoc(doc(firestore('owner-a'), `users/owner-a/tags/${tag.id}`)),
    ]);
    expect(restoredUnit.data()?.deletedAt).toBeNull();
    expect(restoredTag.data()?.deletedAt).toBeNull();
  });

  it('never accepts commands for another authenticated actor', async () => {
    await expect(
      referenceRepository('owner-a').createTag({ actorUid: 'user-b', name: 'Privada' }),
    ).rejects.toBeInstanceOf(FirestoreItemAuthorizationError);
  });
});
