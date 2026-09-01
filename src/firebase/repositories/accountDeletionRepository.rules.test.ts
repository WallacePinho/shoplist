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
  setDoc,
  setLogLevel,
  Timestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';

import { AccountDeletionBlockedError } from '@/features/profile/services';

import { FirestoreItemReferenceRepository } from './firestoreItemReferenceRepository';
import { FirestoreListRepository } from './firestoreListRepository';
import { FirestorePersonalCatalogRepository } from './personalCatalogRepository';
import {
  FirestoreAccountDeletionAuthorizationError,
  FirestoreAccountDeletionRepository,
} from './accountDeletionRepository';
import { FirestoreShoppingRepository } from './firestoreShoppingRepository';
import { FirestoreSharingRepository } from './sharingRepository';
import { FirestoreUserProfileRepository } from './userProfileRepository';

const PROJECT_ID = process.env.GCLOUD_PROJECT ?? 'shoplist-local';
const RULES = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');
const FIXED_TIME = Timestamp.fromDate(new Date('2026-08-31T12:00:00.000Z'));
const FUTURE_TIME = Timestamp.fromDate(new Date('2027-08-31T12:00:00.000Z'));

let testEnvironment: RulesTestEnvironment;

function emulatorAddress(): { host: string; port: number } {
  const [host = '127.0.0.1', portText = '8080'] = (
    process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
  ).split(':');
  return { host, port: Number(portText) };
}

function context(uid: string, authTimeSeconds = Math.floor(Date.now() / 1_000)): RulesTestContext {
  return testEnvironment.authenticatedContext(uid, {
    auth_time: authTimeSeconds,
    email: `${uid}@example.com`,
    email_verified: true,
  });
}

function firestore(uid: string, authTimeSeconds?: number): Firestore {
  return context(uid, authTimeSeconds).firestore() as unknown as Firestore;
}

async function createProfile(uid: string): Promise<void> {
  await new FirestoreUserProfileRepository(firestore(uid)).ensureProfile({
    uid,
    displayName: uid,
    email: `${uid}@example.com`,
    emailNormalized: `${uid}@example.com`,
    phoneNumber: null,
    photoURL: null,
  });
}

function listRepository(uid: string): FirestoreListRepository {
  return new FirestoreListRepository(firestore(uid), uid);
}

function createShoppingList(uid: string) {
  return listRepository(uid).createList({
    actorUid: uid,
    name: `Compras de ${uid}`,
    type: 'shopping',
    description: null,
    categoryId: null,
    categoryNameSnapshot: null,
    budgetCents: 50_000,
    sortMode: 'category',
    completedItemsBehavior: 'move_to_bottom',
  });
}

function emailInvitation(
  id: string,
  values: {
    invitedBy: string;
    inviteeEmailNormalized: string;
    listId: string;
    respondedBy?: string | null;
  },
): { readonly id: string; readonly data: DocumentData } {
  const respondedBy = values.respondedBy ?? null;
  return {
    id,
    data: {
      listId: values.listId,
      listNameSnapshot: 'Lista compartilhada',
      type: 'email',
      role: 'viewer',
      invitedBy: values.invitedBy,
      inviterNameSnapshot: values.invitedBy,
      inviteeEmailNormalized: values.inviteeEmailNormalized,
      status: respondedBy === null ? 'pending' : 'accepted',
      expiresAt: FUTURE_TIME,
      createdAt: FIXED_TIME,
      respondedAt: respondedBy === null ? null : FIXED_TIME,
      respondedBy,
      revokedAt: null,
      revokedBy: null,
    },
  };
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

describe('FirestoreAccountDeletionRepository', () => {
  it('blocks an owner of a shared list before creating a lock or mutating data', async () => {
    const uid = 'blocked-owner';
    await createProfile(uid);
    const list = await createShoppingList(uid);
    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const admin = adminContext.firestore();
      const batch = writeBatch(admin);
      batch.set(doc(admin, `lists/${list.id}/members/viewer-b`), {
        uid: 'viewer-b',
        role: 'viewer',
        joinedAt: FIXED_TIME,
        invitedBy: uid,
        displayNameSnapshot: 'Viewer',
        photoURLSnapshot: null,
      });
      batch.set(doc(admin, `users/${uid}/categories/private-category`), {
        ownerUid: uid,
        source: 'personal',
        kind: 'item',
        name: 'Privada',
        normalizedName: 'privada',
        sortOrder: 1,
        archived: false,
        deletedAt: null,
        createdAt: FIXED_TIME,
        updatedAt: FIXED_TIME,
      });
      await batch.commit();
    });

    const repository = new FirestoreAccountDeletionRepository(firestore(uid), uid);
    await expect(
      repository.deleteData({
        uid,
        verifiedEmailNormalized: `${uid}@example.com`,
      }),
    ).rejects.toBeInstanceOf(AccountDeletionBlockedError);

    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const admin = adminContext.firestore();
      const [lock, profile, storedList, category] = await Promise.all([
        getDoc(doc(admin, `accountDeletionLocks/${uid}`)),
        getDoc(doc(admin, `users/${uid}`)),
        getDoc(doc(admin, `lists/${list.id}`)),
        getDoc(doc(admin, `users/${uid}/categories/private-category`)),
      ]);
      expect(lock.exists()).toBe(false);
      expect(profile.exists()).toBe(true);
      expect(storedList.data()?.deletedAt).toBeNull();
      expect(category.exists()).toBe(true);
    });
  });

  it('deletes paginated private data and relationships while retaining only safe shared snapshots', async () => {
    const uid = 'delete-owner';
    const ownerDb = firestore(uid);
    await createProfile(uid);
    const privateList = await createShoppingList(uid);
    const otherList = await createShoppingList('other-owner');
    const shopping = new FirestoreShoppingRepository(ownerDb, uid);
    const references = new FirestoreItemReferenceRepository(ownerDb, uid);
    const personalCatalog = new FirestorePersonalCatalogRepository(ownerDb, uid);
    const session = await shopping.startSession({
      actorUid: uid,
      actorDisplayName: 'Delete Owner',
      listId: privateList.id,
      listName: privateList.name,
      role: 'owner',
      defaultStoreId: null,
      defaultStoreNameSnapshot: null,
    });
    await Promise.all([
      references.createItemCategory({ actorUid: uid, name: 'Alimentos' }),
      references.createUnit({ actorUid: uid, name: 'Pacote', abbreviation: 'pct' }),
      references.createTag({ actorUid: uid, name: 'Mensal' }),
      shopping.createStore({ actorUid: uid, name: 'Mercado local', notes: null }),
      personalCatalog.createItem({
        actorUid: uid,
        name: 'Arroz',
        normalizedName: 'arroz',
        categoryId: null,
        defaultUnit: null,
        tags: [],
        basedOnGlobalItemId: null,
        aliases: [],
        searchTokens: [],
        searchPrefixes: [],
        favorite: true,
      }),
    ]);

    const outgoing = emailInvitation('outgoing-invite', {
      invitedBy: uid,
      inviteeEmailNormalized: 'recipient@example.com',
      listId: 'already-missing-list',
    });
    const incoming = emailInvitation('incoming-invite', {
      invitedBy: 'other-owner',
      inviteeEmailNormalized: `${uid}@example.com`,
      listId: otherList.id,
    });
    const unrelated = emailInvitation('unrelated-invite', {
      invitedBy: 'other-owner',
      inviteeEmailNormalized: 'someone-else@example.com',
      listId: otherList.id,
    });
    const respondedLinkId = 'b'.repeat(64);

    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const admin = adminContext.firestore();
      const batch = writeBatch(admin);
      batch.update(doc(admin, `lists/${privateList.id}/purchaseSessions/${session.id}`), {
        finalizationState: 'materializing',
        finalizationCommitId: 'commit-in-progress',
        finalizationStartedAt: FIXED_TIME,
        pendingItemsResolution: 'keep_in_list',
        pendingListId: null,
        pendingListNameSnapshot: null,
        materializedItemCount: 1,
      });
      batch.set(
        doc(admin, `lists/${privateList.id}/purchaseSessions/${session.id}/records/record-a`),
        { snapshot: true },
      );
      batch.set(doc(admin, `lists/${privateList.id}/priceRecords/price-a`), { snapshot: true });
      batch.set(doc(admin, `lists/${otherList.id}/members/${uid}`), {
        uid,
        role: 'viewer',
        joinedAt: FIXED_TIME,
        invitedBy: 'other-owner',
        displayNameSnapshot: 'Delete Owner',
        photoURLSnapshot: null,
      });
      batch.set(doc(admin, `lists/${otherList.id}/activity/retained-snapshot`), {
        listId: otherList.id,
        type: 'member_joined',
        actorUid: uid,
        actorNameSnapshot: 'Delete Owner',
        memberUid: uid,
        memberNameSnapshot: 'Delete Owner',
        metadata: {},
        createdAt: FIXED_TIME,
        expiresAt: null,
      });
      batch.set(doc(admin, `invitations/${outgoing.id}`), outgoing.data);
      batch.set(doc(admin, `invitations/${incoming.id}`), incoming.data);
      batch.set(doc(admin, `invitations/${unrelated.id}`), unrelated.data);
      batch.set(doc(admin, `invitations/${respondedLinkId}`), {
        listId: otherList.id,
        listNameSnapshot: otherList.name,
        type: 'link',
        role: 'viewer',
        invitedBy: 'other-owner',
        inviterNameSnapshot: 'Other Owner',
        tokenHash: respondedLinkId,
        status: 'accepted',
        expiresAt: FUTURE_TIME,
        createdAt: FIXED_TIME,
        respondedAt: FIXED_TIME,
        respondedBy: uid,
        revokedAt: null,
        revokedBy: null,
      });
      for (let index = 0; index < 101; index += 1) {
        batch.set(doc(admin, `users/${uid}/categories/category-${index}`), {
          ownerUid: uid,
          source: 'personal',
          kind: 'item',
          name: `Categoria ${index}`,
          normalizedName: `categoria ${index}`,
          sortOrder: index,
          archived: false,
          deletedAt: null,
          createdAt: FIXED_TIME,
          updatedAt: FIXED_TIME,
        });
      }
      for (let index = 0; index < 25; index += 1) {
        const operationId = `missing-target-${index}`;
        batch.set(doc(admin, `users/${uid}/listDuplications/${operationId}`), {
          ownerUid: uid,
          targetListId: operationId,
          sourceListId: privateList.id,
          requestHash: 'a'.repeat(64),
          state: 'ready',
          createdAt: FIXED_TIME,
          updatedAt: FIXED_TIME,
        });
      }
      await batch.commit();
    });

    const progress: string[] = [];
    const repository = new FirestoreAccountDeletionRepository(ownerDb, uid);
    try {
      await repository.deleteData({ uid, verifiedEmailNormalized: `${uid}@example.com` }, (entry) =>
        progress.push(entry.phase),
      );
    } catch (cause: unknown) {
      throw new Error(`A exclusão falhou após: ${progress.join(', ')}`, { cause });
    }

    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const admin = adminContext.firestore();
      const [
        lock,
        profile,
        deletedList,
        nestedRecord,
        privateSessions,
        privatePrices,
        privateActivity,
        sharedList,
        removedMembership,
        retainedActivity,
        categories,
        catalog,
        units,
        stores,
        tags,
        outgoingInvitation,
        incomingInvitation,
        respondedInvitation,
        unrelatedInvitation,
        ledgers,
      ] = await Promise.all([
        getDoc(doc(admin, `accountDeletionLocks/${uid}`)),
        getDoc(doc(admin, `users/${uid}`)),
        getDoc(doc(admin, `lists/${privateList.id}`)),
        getDoc(
          doc(admin, `lists/${privateList.id}/purchaseSessions/${session.id}/records/record-a`),
        ),
        getDocs(collection(admin, `lists/${privateList.id}/purchaseSessions`)),
        getDocs(collection(admin, `lists/${privateList.id}/priceRecords`)),
        getDocs(collection(admin, `lists/${privateList.id}/activity`)),
        getDoc(doc(admin, `lists/${otherList.id}`)),
        getDoc(doc(admin, `lists/${otherList.id}/members/${uid}`)),
        getDoc(doc(admin, `lists/${otherList.id}/activity/retained-snapshot`)),
        getDocs(collection(admin, `users/${uid}/categories`)),
        getDocs(collection(admin, `users/${uid}/personalCatalog`)),
        getDocs(collection(admin, `users/${uid}/units`)),
        getDocs(collection(admin, `users/${uid}/stores`)),
        getDocs(collection(admin, `users/${uid}/tags`)),
        getDoc(doc(admin, `invitations/${outgoing.id}`)),
        getDoc(doc(admin, `invitations/${incoming.id}`)),
        getDoc(doc(admin, `invitations/${respondedLinkId}`)),
        getDoc(doc(admin, `invitations/${unrelated.id}`)),
        getDocs(collection(admin, `users/${uid}/listDuplications`)),
      ]);
      expect(lock.data()).toMatchObject({ uid, state: 'deleting' });
      expect(profile.exists()).toBe(false);
      expect(deletedList.exists()).toBe(false);
      expect(nestedRecord.exists()).toBe(false);
      expect(privateSessions.empty).toBe(true);
      expect(privatePrices.empty).toBe(true);
      expect(privateActivity.empty).toBe(true);
      expect(sharedList.exists()).toBe(true);
      expect(removedMembership.exists()).toBe(false);
      expect(retainedActivity.exists()).toBe(true);
      expect(categories.empty).toBe(true);
      expect(catalog.empty).toBe(true);
      expect(units.empty).toBe(true);
      expect(stores.empty).toBe(true);
      expect(tags.empty).toBe(true);
      expect(outgoingInvitation.exists()).toBe(false);
      expect(incomingInvitation.exists()).toBe(false);
      expect(respondedInvitation.exists()).toBe(false);
      expect(unrelatedInvitation.exists()).toBe(true);
      expect(ledgers.empty).toBe(true);
    });

    expect(progress).toContain('checking');
    expect(progress).toContain('lists');
    expect(progress).toContain('memberships');
    expect(progress).toContain('invitations');
    expect(progress).toContain('personal_data');
    expect(progress.at(-1)).toBe('profile');
    await expect(
      listRepository(uid).createList({
        actorUid: uid,
        name: 'Não pode renascer',
        type: 'generic',
        description: null,
        categoryId: null,
        categoryNameSnapshot: null,
        budgetCents: null,
        sortMode: 'manual',
        completedItemsBehavior: 'keep_position',
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(
      new FirestoreUserProfileRepository(ownerDb).ensureProfile({
        uid,
        displayName: 'Delete Owner',
        email: `${uid}@example.com`,
        emailNormalized: `${uid}@example.com`,
        phoneNumber: null,
        photoURL: null,
      }),
    ).resolves.toBeUndefined();
    await expect(getDoc(doc(ownerDb, `lists/${otherList.id}`))).rejects.toMatchObject({
      code: 'permission-denied',
    });
    await expect(
      getDoc(doc(firestore('unrelated-user'), `accountDeletionLocks/${uid}`)),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  }, 60_000);

  it('recovers and purges a duplication target created before its owner membership', async () => {
    const uid = 'checkpoint-owner';
    await createProfile(uid);
    const source = await createShoppingList(uid);
    const operationId = 'partial-duplication-operation';

    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const admin = adminContext.firestore();
      const sourceSnapshot = await getDoc(doc(admin, `lists/${source.id}`));
      const sourceData = sourceSnapshot.data();
      if (sourceData === undefined) throw new Error('Lista fonte ausente.');
      const batch = writeBatch(admin);
      batch.set(doc(admin, `lists/${operationId}`), {
        ...sourceData,
        name: 'Cópia interrompida',
        normalizedName: 'copia interrompida',
        duplicationOperationId: operationId,
        duplicationRequestHash: 'c'.repeat(64),
        duplicationSourceListId: source.id,
        duplicationState: 'copying',
        duplicationExpectedItemCount: 0,
        duplicationItemsCopied: 0,
        duplicationExpectedMemberCount: 0,
        duplicationMembersCopied: 0,
      });
      batch.set(doc(admin, `users/${uid}/listDuplications/${operationId}`), {
        ownerUid: uid,
        targetListId: operationId,
        sourceListId: source.id,
        requestHash: 'c'.repeat(64),
        state: 'initializing',
        createdAt: FIXED_TIME,
        updatedAt: FIXED_TIME,
      });
      await batch.commit();
    });

    const repository = new FirestoreAccountDeletionRepository(firestore(uid), uid);
    await repository.deleteData({
      uid,
      verifiedEmailNormalized: `${uid}@example.com`,
    });

    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const admin = adminContext.firestore();
      expect((await getDoc(doc(admin, `lists/${operationId}`))).exists()).toBe(false);
      expect((await getDoc(doc(admin, `lists/${operationId}/members/${uid}`))).exists()).toBe(
        false,
      );
      expect(
        (await getDoc(doc(admin, `users/${uid}/listDuplications/${operationId}`))).exists(),
      ).toBe(false);
    });
  });

  it('resumes cleanup from a list already marked as purging', async () => {
    const uid = 'retry-owner';
    await createProfile(uid);
    const list = await createShoppingList(uid);
    await listRepository(uid).softDeleteList({ actorUid: uid, listId: list.id });
    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      await updateDoc(doc(adminContext.firestore(), `lists/${list.id}`), {
        purgeState: 'purging',
      });
    });

    await new FirestoreAccountDeletionRepository(firestore(uid), uid).deleteData({
      uid,
      verifiedEmailNormalized: `${uid}@example.com`,
    });

    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const admin = adminContext.firestore();
      expect((await getDoc(doc(admin, `lists/${list.id}`))).exists()).toBe(false);
      expect((await getDoc(doc(admin, `users/${uid}`))).exists()).toBe(false);
      expect((await getDoc(doc(admin, `accountDeletionLocks/${uid}`))).data()?.state).toBe(
        'deleting',
      );
    });
  });

  it('denies a forged duplication ledger from revealing another owner list', async () => {
    const attackerUid = 'ledger-attacker';
    const victimUid = 'ledger-victim';
    await Promise.all([createProfile(attackerUid), createProfile(victimUid)]);
    const [source, victim] = await Promise.all([
      createShoppingList(attackerUid),
      createShoppingList(victimUid),
    ]);
    const attackerDb = firestore(attackerUid);
    const forgedLedger = {
      ownerUid: attackerUid,
      targetListId: victim.id,
      sourceListId: source.id,
      requestHash: 'd'.repeat(64),
      state: 'initializing',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } as const;

    await expect(
      setDoc(doc(attackerDb, `users/${attackerUid}/listDuplications/${victim.id}`), forgedLedger),
    ).rejects.toMatchObject({ code: 'permission-denied' });

    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      await setDoc(
        doc(adminContext.firestore(), `users/${attackerUid}/listDuplications/${victim.id}`),
        {
          ...forgedLedger,
          createdAt: FIXED_TIME,
          updatedAt: FIXED_TIME,
        },
      );
    });
    await setDoc(doc(attackerDb, `accountDeletionLocks/${attackerUid}`), {
      uid: attackerUid,
      state: 'preflight',
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(attackerDb, `accountDeletionLocks/${attackerUid}`), {
      state: 'deleting',
    });

    await expect(getDoc(doc(attackerDb, `lists/${victim.id}`))).rejects.toMatchObject({
      code: 'permission-denied',
    });
  });

  it('requires recent authentication before acquiring the destructive lock', async () => {
    const uid = 'stale-auth-owner';
    await createProfile(uid);
    const staleDb = firestore(uid, Math.floor(Date.now() / 1_000) - 3_600);

    await expect(
      setDoc(doc(staleDb, `accountDeletionLocks/${uid}`), {
        uid,
        state: 'preflight',
        createdAt: serverTimestamp(),
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });

    const freshDb = firestore(uid);
    await setDoc(doc(freshDb, `accountDeletionLocks/${uid}`), {
      uid,
      state: 'preflight',
      createdAt: serverTimestamp(),
    });
    await expect(
      updateDoc(doc(staleDb, `accountDeletionLocks/${uid}`), { state: 'deleting' }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('freezes invitation acceptance while the list owner is in preflight', async () => {
    const ownerUid = 'preflight-owner';
    const recipientUid = 'preflight-recipient';
    await Promise.all([createProfile(ownerUid), createProfile(recipientUid)]);
    const list = await createShoppingList(ownerUid);
    const ownerDb = firestore(ownerUid);
    const ownerActor = {
      uid: ownerUid,
      displayName: 'Preflight Owner',
      email: `${ownerUid}@example.com`,
      emailVerified: true,
      photoURL: null,
    } as const;
    const recipientActor = {
      uid: recipientUid,
      displayName: 'Preflight Recipient',
      email: `${recipientUid}@example.com`,
      emailVerified: true,
      photoURL: null,
    } as const;
    const invitation = await new FirestoreSharingRepository(
      ownerDb,
      ownerUid,
    ).createEmailInvitation({
      listId: list.id,
      listName: list.name,
      actor: ownerActor,
      inviteeEmail: recipientActor.email,
      role: 'viewer',
    });
    await setDoc(doc(ownerDb, `accountDeletionLocks/${ownerUid}`), {
      uid: ownerUid,
      state: 'preflight',
      createdAt: serverTimestamp(),
    });

    const recipientDb = firestore(recipientUid);
    await expect(
      new FirestoreSharingRepository(recipientDb, recipientUid).acceptInvitation({
        invitationId: invitation.id,
        actor: recipientActor,
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      expect(
        (
          await getDoc(doc(adminContext.firestore(), `lists/${list.id}/members/${recipientUid}`))
        ).exists(),
      ).toBe(false);
      expect(
        (await getDoc(doc(adminContext.firestore(), `invitations/${invitation.id}`))).data(),
      ).toMatchObject({ status: 'pending', respondedBy: null });
    });
  });

  it('prevents another owner from adding an account after its preflight starts', async () => {
    const ownerUid = 'membership-owner';
    const deletingUid = 'membership-deleting';
    await Promise.all([createProfile(ownerUid), createProfile(deletingUid)]);
    const list = await createShoppingList(ownerUid);
    await setDoc(doc(firestore(deletingUid), `accountDeletionLocks/${deletingUid}`), {
      uid: deletingUid,
      state: 'preflight',
      createdAt: serverTimestamp(),
    });

    await expect(
      setDoc(doc(firestore(ownerUid), `lists/${list.id}/members/${deletingUid}`), {
        uid: deletingUid,
        role: 'viewer',
        joinedAt: serverTimestamp(),
        invitedBy: ownerUid,
        displayNameSnapshot: 'Deleting member',
        photoURLSnapshot: null,
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('rejects a command for a different authenticated identity before reading data', async () => {
    const repository = new FirestoreAccountDeletionRepository(firestore('actor-a'), 'actor-a');

    await expect(
      repository.deleteData({ uid: 'actor-b', verifiedEmailNormalized: null }),
    ).rejects.toBeInstanceOf(FirestoreAccountDeletionAuthorizationError);
  });
});
