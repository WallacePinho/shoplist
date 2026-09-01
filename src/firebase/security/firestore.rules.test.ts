import { readFileSync } from 'node:fs';

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setLogLevel,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';

import { FirestoreGlobalCatalogRepository } from '../repositories/globalCatalogRepository';
import { FirestoreUserProfileRepository } from '../repositories/userProfileRepository';

const PROJECT_ID = process.env.GCLOUD_PROJECT ?? 'shoplist-local';
const RULES = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');
const FIXED_TIME = Timestamp.fromDate(new Date('2026-08-15T12:00:00.000Z'));
const FUTURE_TIME = Timestamp.fromDate(new Date('2099-08-22T12:00:00.000Z'));
const EXPIRED_TIME = Timestamp.fromDate(new Date('2020-08-01T12:00:00.000Z'));

let testEnvironment: RulesTestEnvironment;

function emulatorAddress(): { host: string; port: number } {
  const [host = '127.0.0.1', portText = '8080'] = (
    process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
  ).split(':');
  return { host, port: Number(portText) };
}

function context(
  uid: string,
  email = `${uid}@example.com`,
  emailVerified = true,
): RulesTestContext {
  return testEnvironment.authenticatedContext(uid, {
    email,
    email_verified: emailVerified,
  });
}

function firestore(uid: string, email?: string, emailVerified?: boolean): Firestore {
  // rules-unit-testing exposes a compat type even though the runtime instance
  // is accepted by the modular SDK (the package's own examples use it so).
  return context(uid, email, emailVerified).firestore() as unknown as Firestore;
}

function listData(ownerUid: string, overrides: DocumentData = {}): DocumentData {
  return {
    name: 'Compras agosto',
    normalizedName: 'compras agosto',
    searchTokens: ['compras', 'agosto'],
    searchPrefixes: ['c', 'co', 'com'],
    description: null,
    type: 'shopping',
    categoryId: null,
    categoryNameSnapshot: null,
    ownerUid,
    status: 'active',
    budgetCents: 70_000,
    sortMode: 'category',
    completedItemsBehavior: 'move_to_bottom',
    activePurchaseSessionId: null,
    deletedAt: null,
    itemCount: 1,
    completedItemCount: 0,
    estimatedTotalCents: 3_190,
    paidTotalCents: 0,
    summaryMutationItemId: null,
    createdBy: ownerUid,
    createdAt: FIXED_TIME,
    updatedBy: ownerUid,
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

function itemData(listId: string, actorUid: string, overrides: DocumentData = {}): DocumentData {
  return {
    listId,
    productKey: 'global:arroz',
    catalogSource: 'global',
    catalogItemId: 'arroz',
    name: 'Arroz',
    normalizedName: 'arroz',
    categoryId: 'alimentos',
    categoryNameSnapshot: 'Alimentos',
    quantity: 1,
    unit: { name: 'pacote', abbreviation: 'pct' },
    notes: null,
    priority: null,
    tags: [],
    estimatedUnitPriceCents: 3_190,
    estimatedTotalPriceCents: 3_190,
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
    sortOrder: 1,
    deletedAt: null,
    createdBy: actorUid,
    createdAt: FIXED_TIME,
    updatedBy: actorUid,
    updatedAt: FIXED_TIME,
    ...overrides,
  };
}

function sessionData(listId: string, actorUid: string, overrides: DocumentData = {}): DocumentData {
  return {
    listId,
    listNameSnapshot: 'Compras agosto',
    status: 'active',
    defaultStoreId: null,
    defaultStoreNameSnapshot: null,
    startedBy: actorUid,
    startedAt: FIXED_TIME,
    completedBy: null,
    completedByNameSnapshot: null,
    completedAt: null,
    cancelledBy: null,
    cancelledAt: null,
    estimatedTotalCents: 3_190,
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
    createdAt: FIXED_TIME,
    updatedAt: FIXED_TIME,
    ...overrides,
  };
}

function emailInvitationData(
  listId: string,
  invitedBy: string,
  email: string,
  overrides: DocumentData = {},
): DocumentData {
  return {
    listId,
    listNameSnapshot: 'Compras agosto',
    type: 'email',
    role: 'editor',
    invitedBy,
    inviterNameSnapshot: 'Owner',
    inviteeEmailNormalized: email.toLowerCase(),
    status: 'pending',
    expiresAt: FUTURE_TIME,
    createdAt: FIXED_TIME,
    respondedAt: null,
    respondedBy: null,
    revokedAt: null,
    revokedBy: null,
    ...overrides,
  };
}

function linkInvitationData(
  invitationId: string,
  listId: string,
  invitedBy: string,
  overrides: DocumentData = {},
): DocumentData {
  return {
    listId,
    listNameSnapshot: 'Compras agosto',
    type: 'link',
    role: 'viewer',
    invitedBy,
    inviterNameSnapshot: 'Owner',
    tokenHash: invitationId,
    status: 'pending',
    expiresAt: FUTURE_TIME,
    createdAt: FIXED_TIME,
    respondedAt: null,
    respondedBy: null,
    revokedAt: null,
    revokedBy: null,
    ...overrides,
  };
}

async function seedDocuments(documents: Readonly<Record<string, DocumentData>>): Promise<void> {
  await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
    const adminFirestore = adminContext.firestore();
    const batch = writeBatch(adminFirestore);
    for (const [path, data] of Object.entries(documents))
      batch.set(doc(adminFirestore, path), data);
    await batch.commit();
  });
}

async function seedSharedList(
  listId = 'private-list',
  roles: Readonly<Record<string, 'owner' | 'editor' | 'viewer'>> = {
    'owner-a': 'owner',
    'editor-b': 'editor',
    'viewer-c': 'viewer',
  },
  overrides: DocumentData = {},
): Promise<void> {
  const documents: Record<string, DocumentData> = {
    [`lists/${listId}`]: listData('owner-a', overrides),
    [`lists/${listId}/items/rice`]: itemData(listId, 'owner-a'),
  };
  for (const [uid, role] of Object.entries(roles)) {
    documents[`lists/${listId}/members/${uid}`] = memberData(uid, role);
  }
  await seedDocuments(documents);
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

describe('private and global data boundaries', () => {
  it('keeps profiles private and rejects unlisted fields', async () => {
    const ownerDb = firestore('user-a');
    const strangerDb = firestore('user-b');
    const profileReference = doc(ownerDb, 'users/user-a');

    await assertSucceeds(
      setDoc(profileReference, {
        uid: 'user-a',
        displayName: 'Usuário A',
        email: 'a@example.com',
        emailNormalized: 'a@example.com',
        phoneNumber: null,
        photoURL: null,
        preferences: { theme: 'system', completedItemsBehavior: 'move_to_bottom' },
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(getDoc(profileReference));
    await assertFails(getDoc(doc(strangerDb, 'users/user-a')));
    await assertFails(updateDoc(profileReference, { admin: true, updatedAt: serverTimestamp() }));
    await assertFails(getDocs(collection(ownerDb, 'users')));
  });

  it('isolates all personal catalog data by owner and validates array content', async () => {
    const ownerDb = firestore('user-a');
    const strangerDb = firestore('user-b');
    const catalogReference = doc(ownerDb, 'users/user-a/personalCatalog/rice');
    const validCatalogItem = {
      source: 'personal',
      ownerUid: 'user-a',
      name: 'Arroz integral',
      normalizedName: 'arroz integral',
      categoryId: null,
      defaultUnit: null,
      tags: ['favorito'],
      basedOnGlobalItemId: 'arroz',
      aliases: ['arroz marrom'],
      searchTokens: ['arroz', 'integral'],
      searchPrefixes: ['a', 'ar', 'arr'],
      favorite: true,
      archived: false,
      deletedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await assertSucceeds(setDoc(catalogReference, validCatalogItem));
    await assertFails(getDoc(doc(strangerDb, 'users/user-a/personalCatalog/rice')));
    await assertFails(
      setDoc(doc(strangerDb, 'users/user-a/personalCatalog/beans'), {
        ...validCatalogItem,
        name: 'Feijão',
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'users/user-a/personalCatalog/invalid'), {
        ...validCatalogItem,
        tags: [{ private: false }],
      }),
    );
  });

  it('keeps categories, custom units, stores, and tags private to their owner', async () => {
    const ownerDb = firestore('user-a');
    const strangerDb = firestore('user-b');
    const audit = {
      ownerUid: 'user-a',
      archived: false,
      deletedAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const personalDocuments: ReadonlyArray<readonly [string, DocumentData]> = [
      [
        'users/user-a/categories/food',
        {
          ...audit,
          source: 'personal',
          kind: 'item',
          name: 'Despensa',
          normalizedName: 'despensa',
          sortOrder: 1,
        },
      ],
      [
        'users/user-a/units/bag',
        {
          ...audit,
          name: 'sacola',
          normalizedName: 'sacola',
          abbreviation: 'sac',
          isCustom: true,
          sortOrder: 1,
        },
      ],
      [
        'users/user-a/stores/market',
        {
          ...audit,
          name: 'Mercado local',
          normalizedName: 'mercado local',
          notes: null,
        },
      ],
      [
        'users/user-a/tags/favorite',
        {
          ...audit,
          name: 'Favorito',
          normalizedName: 'favorito',
        },
      ],
    ];

    for (const [path, data] of personalDocuments) {
      await assertSucceeds(setDoc(doc(ownerDb, path), data));
      await assertFails(getDoc(doc(strangerDb, path)));
    }
    await assertFails(setDoc(doc(ownerDb, 'users/user-a/unknown/data'), { ownerUid: 'user-a' }));
  });

  it('allows authenticated global reads but never client writes', async () => {
    await seedDocuments({
      'globalCatalog/rice': {
        source: 'global',
        name: 'Arroz',
        normalizedName: 'arroz',
        searchPrefixes: ['a', 'ar', 'arr', 'arro', 'arroz'],
        archived: false,
        createdAt: FIXED_TIME,
        updatedAt: FIXED_TIME,
      },
      'globalCategories/food': {
        source: 'global',
        kind: 'item',
        name: 'Alimentos',
        normalizedName: 'alimentos',
        sortOrder: 0,
        archived: false,
        createdAt: FIXED_TIME,
        updatedAt: FIXED_TIME,
      },
      'globalTemplates/blank': {
        name: 'Lista em branco',
        listType: 'generic',
        items: [],
      },
    });

    const userDb = firestore('user-a');
    await assertSucceeds(getDoc(doc(userDb, 'globalCatalog/rice')));
    await assertFails(
      getDoc(doc(testEnvironment.unauthenticatedContext().firestore(), 'globalCatalog/rice')),
    );
    await assertFails(updateDoc(doc(userDb, 'globalCatalog/rice'), { archived: true }));

    const repository = new FirestoreGlobalCatalogRepository(userDb);
    await expect(repository.listItems()).resolves.toHaveLength(1);
    await expect(repository.searchItems('árr')).resolves.toMatchObject([{ id: 'rice' }]);
    await expect(repository.listCategories('item')).resolves.toMatchObject([{ id: 'food' }]);
    await expect(repository.listTemplates()).resolves.toMatchObject([{ id: 'blank' }]);
  });
});

describe('user profile repository', () => {
  it('is idempotent, preserves preferences and creation time, and refreshes identity', async () => {
    const repository = new FirestoreUserProfileRepository(firestore('profile-user'));
    const initialIdentity = {
      uid: 'profile-user',
      displayName: 'profile',
      email: 'Profile@Example.com',
      emailNormalized: 'profile@example.com',
      phoneNumber: null,
      photoURL: null,
    };

    await repository.ensureProfile(initialIdentity);
    await repository.updatePreferences('profile-user', { theme: 'dark' });
    const beforeIdentityRefresh = await repository.get('profile-user');
    expect(beforeIdentityRefresh).not.toBeNull();

    await repository.ensureProfile({ ...initialIdentity, displayName: 'Nome escolhido' });
    const refreshed = await repository.get('profile-user');
    expect(refreshed?.displayName).toBe('Nome escolhido');
    expect(refreshed?.preferences.theme).toBe('dark');
    expect(refreshed?.createdAt.toMillis()).toBe(beforeIdentityRefresh?.createdAt.toMillis());

    const stableUpdatedAt = refreshed?.updatedAt.toMillis();
    await repository.ensureProfile({ ...initialIdentity, displayName: 'Nome escolhido' });
    expect((await repository.get('profile-user'))?.updatedAt.toMillis()).toBe(stableUpdatedAt);
  });
});

describe('list membership and role enforcement', () => {
  beforeEach(async () => {
    await seedSharedList();
  });

  it('allows members to read and denies outsiders', async () => {
    await assertSucceeds(getDoc(doc(firestore('owner-a'), 'lists/private-list')));
    await assertSucceeds(getDoc(doc(firestore('viewer-c'), 'lists/private-list/items/rice')));
    await assertFails(getDoc(doc(firestore('outsider-d'), 'lists/private-list')));
    await assertFails(getDoc(doc(firestore('outsider-d'), 'lists/private-list/items/rice')));
  });

  it('lets editors update items while viewers cannot write', async () => {
    await assertSucceeds(
      updateDoc(doc(firestore('editor-b'), 'lists/private-list/items/rice'), {
        quantity: 2,
        updatedBy: 'editor-b',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(firestore('viewer-c'), 'lists/private-list/items/rice'), {
        quantity: 3,
        updatedBy: 'viewer-c',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('prevents editor administration and promotion of another owner', async () => {
    await assertFails(
      updateDoc(doc(firestore('editor-b'), 'lists/private-list'), {
        status: 'archived',
        updatedBy: 'editor-b',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(firestore('owner-a'), 'lists/private-list/members/editor-b'), {
        role: 'owner',
      }),
    );
    await assertFails(
      updateDoc(doc(firestore('owner-a'), 'lists/private-list'), {
        ownerUid: 'editor-b',
        updatedBy: 'owner-a',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('freezes list lifecycle during an active purchase while allowing aggregate deltas', async () => {
    await seedSharedList('active-shopping', undefined, {
      activePurchaseSessionId: 'session-a',
      itemCount: 1,
      completedItemCount: 0,
      estimatedTotalCents: 3_190,
      paidTotalCents: 0,
    });
    await seedDocuments({
      'lists/active-shopping/purchaseSessions/session-a': sessionData('active-shopping', 'owner-a'),
    });
    const ownerReference = doc(firestore('owner-a'), 'lists/active-shopping');
    await assertFails(
      updateDoc(ownerReference, {
        status: 'archived',
        updatedBy: 'owner-a',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(ownerReference, {
        deletedAt: serverTimestamp(),
        updatedBy: 'owner-a',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(firestore('editor-b'), 'lists/active-shopping'), {
        completedItemCount: -1,
        paidTotalCents: -1,
        summaryMutationItemId: 'rice',
        updatedBy: 'editor-b',
        updatedAt: serverTimestamp(),
      }),
    );
    const editorDb = firestore('editor-b');
    const coordinated = writeBatch(editorDb);
    coordinated.update(doc(editorDb, 'lists/active-shopping/items/rice'), {
      completed: true,
      completedAt: serverTimestamp(),
      completedBy: 'editor-b',
      paidTotalPriceCents: 3_090,
      updatedBy: 'editor-b',
      updatedAt: serverTimestamp(),
    });
    coordinated.update(doc(editorDb, 'lists/active-shopping'), {
      completedItemCount: 1,
      paidTotalCents: 3_090,
      summaryMutationItemId: 'rice',
      updatedBy: 'editor-b',
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(coordinated.commit());
  });

  it('revokes reads and queued-style writes as soon as membership is removed', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const { deleteDoc } = await import('firebase/firestore');
      await deleteDoc(doc(adminContext.firestore(), 'lists/private-list/members/editor-b'));
    });

    const removedDb = firestore('editor-b');
    await assertFails(getDoc(doc(removedDb, 'lists/private-list')));
    await assertFails(
      updateDoc(doc(removedDb, 'lists/private-list/items/rice'), {
        quantity: 9,
        updatedBy: 'editor-b',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('supports a real collection-group membership discovery query only for oneself', async () => {
    const memberDb = firestore('editor-b');
    const ownMemberships = query(
      collectionGroup(memberDb, 'members'),
      where('uid', '==', 'editor-b'),
    );
    await expect(assertSucceeds(getDocs(ownMemberships))).resolves.toMatchObject({ size: 1 });

    const arbitraryMemberships = query(
      collectionGroup(memberDb, 'members'),
      where('role', '==', 'owner'),
    );
    await assertFails(getDocs(arbitraryMemberships));
  });

  it('coordinates member-removal activity with the exact membership deletion', async () => {
    const viewerDb = firestore('viewer-c');
    const looseActivity = {
      listId: 'private-list',
      type: 'member_removed',
      actorUid: 'viewer-c',
      actorNameSnapshot: 'viewer-c',
      itemId: null,
      itemNameSnapshot: null,
      memberUid: 'viewer-c',
      memberNameSnapshot: 'viewer-c',
      metadata: { previousRole: 'viewer', reason: 'self_left' },
      createdAt: serverTimestamp(),
      expiresAt: FUTURE_TIME,
    };
    await assertFails(
      setDoc(doc(viewerDb, 'lists/private-list/activity/loose-leave'), looseActivity),
    );

    const editorDb = firestore('editor-b');
    const forgedThirdPartyRemoval = writeBatch(editorDb);
    forgedThirdPartyRemoval.delete(doc(editorDb, 'lists/private-list/members/viewer-c'));
    forgedThirdPartyRemoval.set(doc(editorDb, 'lists/private-list/activity/forged-removal'), {
      ...looseActivity,
      actorUid: 'editor-b',
      actorNameSnapshot: 'editor-b',
    });
    await assertFails(forgedThirdPartyRemoval.commit());

    const leaveBatch = writeBatch(viewerDb);
    leaveBatch.delete(doc(viewerDb, 'lists/private-list/members/viewer-c'));
    leaveBatch.set(doc(viewerDb, 'lists/private-list/activity/viewer-left'), looseActivity);
    await assertSucceeds(leaveBatch.commit());
    await assertSucceeds(
      getDoc(doc(firestore('owner-a'), 'lists/private-list/activity/viewer-left')),
    );

    const ownerDb = firestore('owner-a');
    const ownerRemoval = writeBatch(ownerDb);
    ownerRemoval.delete(doc(ownerDb, 'lists/private-list/members/editor-b'));
    ownerRemoval.set(doc(ownerDb, 'lists/private-list/activity/editor-removed'), {
      ...looseActivity,
      actorUid: 'owner-a',
      actorNameSnapshot: 'owner-a',
      memberUid: 'editor-b',
      memberNameSnapshot: 'editor-b',
      metadata: { previousRole: 'editor', reason: 'removed_by_owner' },
    });
    await assertSucceeds(ownerRemoval.commit());
  });

  it('requires atomic creation of a list and its owner membership', async () => {
    const ownerDb = firestore('new-owner');
    await assertFails(
      setDoc(doc(ownerDb, 'lists/new-list'), {
        ...listData('new-owner'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    const batch = writeBatch(ownerDb);
    batch.set(doc(ownerDb, 'lists/new-list'), {
      ...listData('new-owner'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(ownerDb, 'lists/new-list/members/new-owner'), {
      ...memberData('new-owner', 'owner'),
      joinedAt: serverTimestamp(),
    });
    await assertSucceeds(batch.commit());
  });

  it('only permanently deletes a list with its owner membership in the final batch', async () => {
    await seedDocuments({
      'lists/deleted-list': listData('owner-a', {
        deletedAt: FIXED_TIME,
        status: 'archived',
        purgeState: 'ready',
      }),
      'lists/deleted-list/members/owner-a': memberData('owner-a', 'owner'),
      'lists/not-purged': listData('owner-a', {
        deletedAt: FIXED_TIME,
        status: 'archived',
      }),
      'lists/not-purged/members/owner-a': memberData('owner-a', 'owner'),
    });
    const ownerDb = firestore('owner-a');
    await assertFails(
      import('firebase/firestore').then(({ deleteDoc }) =>
        deleteDoc(doc(ownerDb, 'lists/deleted-list')),
      ),
    );

    const prematureBatch = writeBatch(ownerDb);
    prematureBatch.delete(doc(ownerDb, 'lists/not-purged/members/owner-a'));
    prematureBatch.delete(doc(ownerDb, 'lists/not-purged'));
    await assertFails(prematureBatch.commit());

    const batch = writeBatch(ownerDb);
    batch.delete(doc(ownerDb, 'lists/deleted-list/members/owner-a'));
    batch.delete(doc(ownerDb, 'lists/deleted-list'));
    await assertSucceeds(batch.commit());
  });
});

describe('item integrity', () => {
  beforeEach(async () => {
    await seedSharedList();
  });

  it('binds completion audit fields to the actor and preserves catalog identity', async () => {
    const editorDb = firestore('editor-b');
    const itemReference = doc(editorDb, 'lists/private-list/items/rice');

    await assertFails(
      updateDoc(itemReference, {
        completed: true,
        completedAt: null,
        completedBy: null,
        updatedBy: 'editor-b',
        updatedAt: serverTimestamp(),
      }),
    );
    const completion = writeBatch(editorDb);
    completion.update(itemReference, {
      completed: true,
      completedAt: serverTimestamp(),
      completedBy: 'editor-b',
      updatedBy: 'editor-b',
      updatedAt: serverTimestamp(),
    });
    completion.update(doc(editorDb, 'lists/private-list'), {
      completedItemCount: 1,
      summaryMutationItemId: 'rice',
      updatedBy: 'editor-b',
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(completion.commit());
    await assertFails(
      updateDoc(doc(firestore('owner-a'), 'lists/private-list/items/rice'), {
        productKey: 'personal:owner-a:another',
        updatedBy: 'owner-a',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('allows a valid editor-created item and enforces soft-delete transitions', async () => {
    const editorDb = firestore('editor-b');
    const itemReference = doc(editorDb, 'lists/private-list/items/beans');
    const creation = writeBatch(editorDb);
    creation.set(itemReference, {
      ...itemData('private-list', 'editor-b', {
        productKey: 'global:feijao',
        catalogItemId: 'feijao',
        name: 'Feijão',
        normalizedName: 'feijao',
      }),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    creation.update(doc(editorDb, 'lists/private-list'), {
      itemCount: 2,
      estimatedTotalCents: 6_380,
      summaryMutationItemId: 'beans',
      updatedBy: 'editor-b',
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(creation.commit());
    const removal = writeBatch(editorDb);
    removal.update(itemReference, {
      deletedAt: serverTimestamp(),
      updatedBy: 'editor-b',
      updatedAt: serverTimestamp(),
    });
    removal.update(doc(editorDb, 'lists/private-list'), {
      itemCount: 1,
      estimatedTotalCents: 3_190,
      summaryMutationItemId: 'beans',
      updatedBy: 'editor-b',
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(removal.commit());
    await assertFails(
      updateDoc(itemReference, {
        deletedAt: Timestamp.fromMillis(1),
        updatedBy: 'editor-b',
        updatedAt: serverTimestamp(),
      }),
    );
    const restoration = writeBatch(editorDb);
    restoration.update(itemReference, {
      deletedAt: null,
      updatedBy: 'editor-b',
      updatedAt: serverTimestamp(),
    });
    restoration.update(doc(editorDb, 'lists/private-list'), {
      itemCount: 2,
      estimatedTotalCents: 6_380,
      summaryMutationItemId: 'beans',
      updatedBy: 'editor-b',
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(restoration.commit());
  });

  it('validates tags and each external link shape', async () => {
    const itemReference = doc(firestore('editor-b'), 'lists/private-list/items/rice');
    await assertFails(
      updateDoc(itemReference, {
        tags: ['ok', { leaked: true }],
        updatedBy: 'editor-b',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(itemReference, {
        links: [{ id: 'unsafe', url: 'javascript:alert(1)' }],
        updatedBy: 'editor-b',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(itemReference, {
        links: [{ id: 'store', label: 'Loja', url: 'https://example.com/item' }],
        updatedBy: 'editor-b',
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

describe('purchase session and immutable history', () => {
  beforeEach(async () => {
    await seedSharedList();
  });

  function startSessionWrite(actorUid: string, sessionId = 'session-1'): Promise<void> {
    const actorDb = firestore(actorUid);
    const batch = writeBatch(actorDb);
    batch.update(doc(actorDb, 'lists/private-list'), {
      activePurchaseSessionId: sessionId,
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(actorDb, `lists/private-list/purchaseSessions/${sessionId}`), {
      ...sessionData('private-list', actorUid),
      startedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return batch.commit();
  }

  it('lets only the owner atomically start one active session', async () => {
    await assertFails(startSessionWrite('editor-b', 'editor-session'));
    await assertFails(startSessionWrite('viewer-c', 'viewer-session'));
    await assertSucceeds(startSessionWrite('owner-a'));
    await assertFails(startSessionWrite('owner-a', 'session-2'));
  });

  it('lets editors mutate provisional item records, keeps viewers read-only, and freezes writes', async () => {
    await assertSucceeds(startSessionWrite('owner-a'));
    const editorDb = firestore('editor-b');
    const itemReference = doc(editorDb, 'lists/private-list/items/rice');
    const provisionalReference = doc(
      editorDb,
      'lists/private-list/purchaseSessions/session-1/records/rice',
    );
    const participation = writeBatch(editorDb);
    participation.update(itemReference, {
      completed: true,
      completedAt: serverTimestamp(),
      completedBy: 'editor-b',
      quantity: 2,
      paidUnitPriceCents: 1_595,
      paidTotalPriceCents: 3_190,
      updatedBy: 'editor-b',
      updatedAt: serverTimestamp(),
    });
    participation.set(provisionalReference, {
      listId: 'private-list',
      purchaseSessionId: 'session-1',
      listItemId: 'rice',
      productKey: 'global:arroz',
      catalogSource: 'global',
      catalogItemId: 'arroz',
      itemNameSnapshot: 'Arroz',
      categoryNameSnapshot: 'Alimentos',
      quantity: 2,
      unit: { name: 'pacote', abbreviation: 'pct' },
      purchased: true,
      paidUnitPriceCents: 1_595,
      paidTotalPriceCents: 3_190,
      storeOverrideId: null,
      storeOverrideNameSnapshot: null,
      updatedBy: 'editor-b',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(participation.commit());
    await assertSucceeds(getDoc(doc(firestore('viewer-c'), provisionalReference.path)));
    await assertFails(
      updateDoc(doc(firestore('viewer-c'), provisionalReference.path), {
        paidTotalPriceCents: 1,
        updatedBy: 'viewer-c',
        updatedAt: serverTimestamp(),
      }),
    );

    await assertSucceeds(
      updateDoc(doc(firestore('owner-a'), 'lists/private-list/purchaseSessions/session-1'), {
        finalizationState: 'freezing',
        finalizationCommitId: 'commit-1',
        finalizationStartedAt: serverTimestamp(),
        pendingItemsResolution: 'keep_in_list',
        pendingListId: null,
        pendingListNameSnapshot: null,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(provisionalReference, {
        paidTotalPriceCents: 3_200,
        updatedBy: 'editor-b',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('requires the finalization machine before completion and locks completed sessions', async () => {
    await assertSucceeds(startSessionWrite('owner-a'));
    const ownerDb = firestore('owner-a');
    const listReference = doc(ownerDb, 'lists/private-list');
    const sessionReference = doc(ownerDb, 'lists/private-list/purchaseSessions/session-1');

    const premature = writeBatch(ownerDb);
    premature.update(listReference, {
      activePurchaseSessionId: null,
      updatedBy: 'owner-a',
      updatedAt: serverTimestamp(),
    });
    premature.update(sessionReference, {
      status: 'completed',
      completedBy: 'owner-a',
      completedByNameSnapshot: 'Owner',
      completedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertFails(premature.commit());

    await assertFails(
      updateDoc(sessionReference, {
        completedBy: 'attacker',
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(firestore('editor-b'), sessionReference.path), {
        finalizationState: 'freezing',
        finalizationCommitId: 'forged',
        finalizationStartedAt: serverTimestamp(),
        pendingItemsResolution: 'keep_in_list',
        pendingListId: null,
        pendingListNameSnapshot: null,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(sessionReference, {
        finalizationState: 'freezing',
        finalizationCommitId: 'commit-1',
        finalizationStartedAt: serverTimestamp(),
        pendingItemsResolution: 'keep_in_list',
        pendingListId: null,
        updatedAt: serverTimestamp(),
      }),
    );
    await assertSucceeds(
      updateDoc(sessionReference, {
        finalizationState: 'materializing',
        updatedAt: serverTimestamp(),
      }),
    );
    const sessionPayload: unknown = (await getDoc(sessionReference)).data();
    const finalizationStartedAt: unknown =
      typeof sessionPayload === 'object' && sessionPayload !== null
        ? (sessionPayload as Record<string, unknown>)['finalizationStartedAt']
        : undefined;
    expect(finalizationStartedAt).toBeInstanceOf(Timestamp);

    const recordReference = doc(ownerDb, 'lists/private-list/priceRecords/session-1_rice');
    const priceRecordPayload = {
      listId: 'private-list',
      listNameSnapshot: 'Compras agosto',
      listItemId: 'rice',
      purchaseSessionId: 'session-1',
      finalizationCommitId: 'commit-1',
      productKey: 'global:arroz',
      catalogSource: 'global',
      catalogItemId: 'arroz',
      itemNameSnapshot: 'Arroz',
      normalizedItemName: 'arroz',
      searchTokens: ['arroz'],
      searchPrefixes: ['a', 'ar', 'arr', 'arro', 'arroz'],
      categoryNameSnapshot: 'Alimentos',
      storeId: null,
      storeNameSnapshot: null,
      quantity: 1,
      unitSnapshot: 'pct',
      unitPriceCents: 3_190,
      priceKnown: true,
      totalPriceCents: 3_190,
      purchasedAt: finalizationStartedAt,
      recordedBy: 'editor-b',
    };
    await assertSucceeds(setDoc(recordReference, priceRecordPayload));
    await assertFails(
      setDoc(doc(ownerDb, 'lists/private-list/priceRecords/random-id'), priceRecordPayload),
    );
    await assertSucceeds(
      updateDoc(sessionReference, {
        estimatedTotalCents: 3_190,
        paidTotalCents: 3_190,
        purchasedItemCount: 1,
        pendingItemCount: 0,
        materializedItemCount: 1,
        finalizationState: 'ready',
        updatedAt: serverTimestamp(),
      }),
    );

    const completion = writeBatch(ownerDb);
    completion.update(listReference, {
      activePurchaseSessionId: null,
      paidTotalCents: 3_190,
      updatedBy: 'owner-a',
      updatedAt: serverTimestamp(),
    });
    completion.update(sessionReference, {
      status: 'completed',
      completedBy: 'owner-a',
      completedByNameSnapshot: 'Owner',
      completedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await assertSucceeds(completion.commit());
    await assertFails(updateDoc(sessionReference, { paidTotalCents: 1 }));
    await assertFails(updateDoc(recordReference, { totalPriceCents: 1 }));
  });
});

describe('activity', () => {
  beforeEach(async () => {
    await seedSharedList();
  });

  it('requires the exact coordinated item transition and remains append-only', async () => {
    const editorDb = firestore('editor-b');
    const activityReference = doc(editorDb, 'lists/private-list/activity/event-1');
    const activity = {
      listId: 'private-list',
      type: 'item_completed',
      actorUid: 'editor-b',
      actorNameSnapshot: 'Editor',
      itemId: 'rice',
      itemNameSnapshot: 'Arroz',
      memberUid: null,
      memberNameSnapshot: null,
      metadata: {},
      createdAt: serverTimestamp(),
      expiresAt: FUTURE_TIME,
    };
    await assertFails(setDoc(activityReference, activity));

    const coordinated = writeBatch(editorDb);
    coordinated.update(doc(editorDb, 'lists/private-list/items/rice'), {
      completed: true,
      completedAt: serverTimestamp(),
      completedBy: 'editor-b',
      updatedBy: 'editor-b',
      updatedAt: serverTimestamp(),
    });
    coordinated.update(doc(editorDb, 'lists/private-list'), {
      completedItemCount: 1,
      summaryMutationItemId: 'rice',
      updatedBy: 'editor-b',
      updatedAt: serverTimestamp(),
    });
    coordinated.set(activityReference, activity);
    await assertSucceeds(coordinated.commit());
    await assertSucceeds(getDoc(doc(firestore('viewer-c'), activityReference.path)));
    await assertFails(
      setDoc(doc(firestore('viewer-c'), 'lists/private-list/activity/event-2'), activity),
    );
    await assertFails(
      setDoc(doc(editorDb, 'lists/private-list/activity/forged-snapshot'), {
        ...activity,
        itemNameSnapshot: 'Item forjado',
      }),
    );
    await assertFails(updateDoc(activityReference, { itemNameSnapshot: 'Alterado' }));
  });
});

describe('invitations', () => {
  beforeEach(async () => {
    await seedSharedList('invite-list', { 'owner-a': 'owner' });
  });

  it('does not allow arbitrary enumeration and requires verified matching e-mail', async () => {
    await seedDocuments({
      'invitations/email-invite': emailInvitationData(
        'invite-list',
        'owner-a',
        'recipient@example.com',
      ),
    });
    const recipientDb = firestore('recipient', 'recipient@example.com', true);
    const targetedQuery = query(
      collection(recipientDb, 'invitations'),
      where('type', '==', 'email'),
      where('inviteeEmailNormalized', '==', 'recipient@example.com'),
      where('status', '==', 'pending'),
    );
    await expect(assertSucceeds(getDocs(targetedQuery))).resolves.toMatchObject({ size: 1 });
    await assertFails(getDocs(collection(recipientDb, 'invitations')));
    await assertFails(
      getDocs(
        query(
          collection(firestore('recipient', 'recipient@example.com', false), 'invitations'),
          where('type', '==', 'email'),
          where('inviteeEmailNormalized', '==', 'recipient@example.com'),
        ),
      ),
    );
    await assertFails(
      getDoc(doc(firestore('other', 'other@example.com'), 'invitations/email-invite')),
    );
  });

  it('accepts only in an atomic batch for the intended recipient and is single-use', async () => {
    await seedDocuments({
      'invitations/email-invite': emailInvitationData(
        'invite-list',
        'owner-a',
        'recipient@example.com',
      ),
    });

    const wrongDb = firestore('wrong-user', 'wrong@example.com');
    const wrongBatch = writeBatch(wrongDb);
    wrongBatch.update(doc(wrongDb, 'invitations/email-invite'), {
      status: 'accepted',
      respondedBy: 'wrong-user',
      respondedAt: serverTimestamp(),
    });
    wrongBatch.set(doc(wrongDb, 'lists/invite-list/members/wrong-user'), {
      uid: 'wrong-user',
      role: 'editor',
      joinedAt: serverTimestamp(),
      invitedBy: 'owner-a',
      invitationId: 'email-invite',
      displayNameSnapshot: 'Wrong',
      photoURLSnapshot: null,
    });
    await assertFails(wrongBatch.commit());

    const recipientDb = firestore('recipient', 'recipient@example.com');
    await assertFails(
      updateDoc(doc(recipientDb, 'invitations/email-invite'), {
        status: 'accepted',
        respondedBy: 'recipient',
        respondedAt: serverTimestamp(),
      }),
    );

    const mismatchedActivityBatch = writeBatch(recipientDb);
    mismatchedActivityBatch.update(doc(recipientDb, 'invitations/email-invite'), {
      status: 'accepted',
      respondedBy: 'recipient',
      respondedAt: serverTimestamp(),
    });
    mismatchedActivityBatch.set(doc(recipientDb, 'lists/invite-list/members/recipient'), {
      uid: 'recipient',
      role: 'editor',
      joinedAt: serverTimestamp(),
      invitedBy: 'owner-a',
      invitationId: 'email-invite',
      displayNameSnapshot: 'Recipient',
      photoURLSnapshot: null,
    });
    mismatchedActivityBatch.set(
      doc(recipientDb, 'lists/invite-list/activity/mismatched-acceptance'),
      {
        listId: 'invite-list',
        type: 'member_added',
        actorUid: 'recipient',
        actorNameSnapshot: 'Recipient',
        itemId: null,
        itemNameSnapshot: null,
        memberUid: 'recipient',
        memberNameSnapshot: 'Recipient',
        metadata: { invitationId: 'email-invite', role: 'viewer' },
        createdAt: serverTimestamp(),
        expiresAt: FUTURE_TIME,
      },
    );
    await assertFails(mismatchedActivityBatch.commit());

    const acceptedBatch = writeBatch(recipientDb);
    acceptedBatch.update(doc(recipientDb, 'invitations/email-invite'), {
      status: 'accepted',
      respondedBy: 'recipient',
      respondedAt: serverTimestamp(),
    });
    acceptedBatch.set(doc(recipientDb, 'lists/invite-list/members/recipient'), {
      uid: 'recipient',
      role: 'editor',
      joinedAt: serverTimestamp(),
      invitedBy: 'owner-a',
      invitationId: 'email-invite',
      displayNameSnapshot: 'Recipient',
      photoURLSnapshot: null,
    });
    acceptedBatch.set(doc(recipientDb, 'lists/invite-list/activity/recipient-accepted'), {
      listId: 'invite-list',
      type: 'member_added',
      actorUid: 'recipient',
      actorNameSnapshot: 'Recipient',
      itemId: null,
      itemNameSnapshot: null,
      memberUid: 'recipient',
      memberNameSnapshot: 'Recipient',
      metadata: { invitationId: 'email-invite', role: 'editor' },
      createdAt: serverTimestamp(),
      expiresAt: FUTURE_TIME,
    });
    await assertSucceeds(acceptedBatch.commit());
    await assertSucceeds(getDoc(doc(recipientDb, 'lists/invite-list')));
    await assertSucceeds(getDoc(doc(recipientDb, 'lists/invite-list/activity/recipient-accepted')));

    const replay = writeBatch(recipientDb);
    replay.update(doc(recipientDb, 'invitations/email-invite'), {
      status: 'accepted',
      respondedBy: 'recipient',
      respondedAt: serverTimestamp(),
    });
    replay.set(doc(recipientDb, 'lists/invite-list/members/replay'), {
      uid: 'replay',
      role: 'editor',
      joinedAt: serverTimestamp(),
    });
    await assertFails(replay.commit());
  });

  it('protects link tokens from listing and rejects expired, revoked, or reused links', async () => {
    const validHash = 'a'.repeat(64);
    const expiredHash = 'b'.repeat(64);
    await seedDocuments({
      [`invitations/${validHash}`]: linkInvitationData(validHash, 'invite-list', 'owner-a'),
      [`invitations/${expiredHash}`]: linkInvitationData(expiredHash, 'invite-list', 'owner-a', {
        expiresAt: EXPIRED_TIME,
      }),
    });
    const holderDb = firestore('link-holder');
    await assertSucceeds(getDoc(doc(holderDb, `invitations/${validHash}`)));
    await assertFails(
      getDocs(query(collection(holderDb, 'invitations'), where('type', '==', 'link'))),
    );

    const expiredBatch = writeBatch(holderDb);
    expiredBatch.update(doc(holderDb, `invitations/${expiredHash}`), {
      status: 'accepted',
      respondedBy: 'link-holder',
      respondedAt: serverTimestamp(),
    });
    expiredBatch.set(doc(holderDb, 'lists/invite-list/members/link-holder'), {
      uid: 'link-holder',
      role: 'viewer',
      joinedAt: serverTimestamp(),
      invitedBy: 'owner-a',
      invitationId: expiredHash,
    });
    await assertFails(expiredBatch.commit());

    await assertSucceeds(
      updateDoc(doc(firestore('owner-a'), `invitations/${validHash}`), {
        status: 'revoked',
        revokedBy: 'owner-a',
        revokedAt: serverTimestamp(),
      }),
    );
    const revokedBatch = writeBatch(holderDb);
    revokedBatch.update(doc(holderDb, `invitations/${validHash}`), {
      status: 'accepted',
      respondedBy: 'link-holder',
      respondedAt: serverTimestamp(),
    });
    revokedBatch.set(doc(holderDb, 'lists/invite-list/members/link-holder'), {
      uid: 'link-holder',
      role: 'viewer',
      joinedAt: serverTimestamp(),
      invitationId: validHash,
    });
    await assertFails(revokedBatch.commit());
  });

  it('only lets the owner create normalized invitations and preserves audit lanes', async () => {
    const ownerDb = firestore('owner-a');
    await assertSucceeds(
      setDoc(doc(ownerDb, 'invitations/new-email'), {
        ...emailInvitationData('invite-list', 'owner-a', 'new@example.com'),
        createdAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(ownerDb, 'invitations/not-normalized'), {
        ...emailInvitationData('invite-list', 'owner-a', 'UPPER@example.com'),
        inviteeEmailNormalized: 'UPPER@example.com',
        createdAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(firestore('viewer-c'), 'invitations/forged'), {
        ...emailInvitationData('invite-list', 'viewer-c', 'new@example.com'),
        createdAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(firestore('new-recipient', 'new@example.com'), 'invitations/new-email'), {
        status: 'declined',
        respondedBy: 'new-recipient',
        respondedAt: serverTimestamp(),
        revokedBy: 'new-recipient',
      }),
    );
  });
});
