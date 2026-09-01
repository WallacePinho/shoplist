import { readFileSync } from 'node:fs';

import {
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setLogLevel,
  Timestamp,
  writeBatch,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';

import type { SharingActor } from '@/features/sharing';

import { FirestoreSharingRepository } from './sharingRepository';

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

function context(uid: string, email: string, emailVerified = true): RulesTestContext {
  return testEnvironment.authenticatedContext(uid, {
    email,
    email_verified: emailVerified,
  });
}

function firestore(uid: string, email: string): Firestore {
  return context(uid, email).firestore() as unknown as Firestore;
}

function actor(uid: string, email: string, displayName: string): SharingActor {
  return { uid, email, displayName, emailVerified: true, photoURL: null };
}

function listData(): DocumentData {
  return {
    name: 'Compras Agosto',
    normalizedName: 'compras agosto',
    description: null,
    type: 'shopping',
    categoryId: null,
    categoryNameSnapshot: null,
    ownerUid: 'owner-a',
    status: 'active',
    budgetCents: null,
    sortMode: 'category',
    completedItemsBehavior: 'move_to_bottom',
    activePurchaseSessionId: null,
    deletedAt: null,
    purgeAfter: null,
    purgeState: 'none',
    itemCount: 0,
    completedItemCount: 0,
    estimatedTotalCents: 0,
    paidTotalCents: 0,
    createdBy: 'owner-a',
    createdAt: FIXED_TIME,
    updatedBy: 'owner-a',
    updatedAt: FIXED_TIME,
  };
}

async function seedList(extraMembers: Readonly<Record<string, 'editor' | 'viewer'>> = {}) {
  await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
    const batch = writeBatch(adminContext.firestore());
    batch.set(doc(adminContext.firestore(), 'lists/list-a'), listData());
    batch.set(doc(adminContext.firestore(), 'lists/list-a/members/owner-a'), {
      uid: 'owner-a',
      role: 'owner',
      joinedAt: FIXED_TIME,
      invitedBy: null,
      displayNameSnapshot: 'Wallace',
      photoURLSnapshot: null,
    });
    for (const [uid, role] of Object.entries(extraMembers)) {
      batch.set(doc(adminContext.firestore(), `lists/list-a/members/${uid}`), {
        uid,
        role,
        joinedAt: FIXED_TIME,
        invitedBy: 'owner-a',
        displayNameSnapshot: uid,
        photoURLSnapshot: null,
      });
    }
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
  await seedList();
});

afterAll(async () => {
  await testEnvironment.cleanup();
});

describe('FirestoreSharingRepository under Security Rules', () => {
  it('creates and atomically accepts a targeted e-mail invitation with activity', async () => {
    const owner = actor('owner-a', 'owner@example.com', 'Wallace');
    const recipient = actor('recipient-b', 'bel@example.com', 'Bel');
    const ownerRepository = new FirestoreSharingRepository(
      firestore(owner.uid, owner.email ?? ''),
      owner.uid,
    );
    const invitation = await ownerRepository.createEmailInvitation({
      listId: 'list-a',
      listName: 'Compras Agosto',
      actor: owner,
      inviteeEmail: ' BEL@Example.COM ',
      role: 'editor',
    });
    expect(invitation).toMatchObject({
      type: 'email',
      inviteeEmailNormalized: 'bel@example.com',
      status: 'pending',
    });

    const recipientDb = firestore(recipient.uid, recipient.email ?? '');
    const recipientRepository = new FirestoreSharingRepository(recipientDb, recipient.uid);
    await expect(
      recipientRepository.acceptInvitation({ invitationId: invitation.id, actor: recipient }),
    ).resolves.toBe('list-a');
    await assertSucceeds(getDoc(doc(recipientDb, 'lists/list-a')));
    expect((await getDoc(doc(recipientDb, `lists/list-a/members/${recipient.uid}`))).exists()).toBe(
      true,
    );

    const accepted = await recipientRepository.getInvitation(invitation.id, recipient);
    expect(accepted?.status).toBe('accepted');
  });

  it('persists only a link hash and coordinates owner removal and self-leave', async () => {
    const owner = actor('owner-a', 'owner@example.com', 'Wallace');
    const ownerDb = firestore(owner.uid, owner.email ?? '');
    const ownerRepository = new FirestoreSharingRepository(ownerDb, owner.uid);
    const created = await ownerRepository.createLinkInvitation({
      listId: 'list-a',
      listName: 'Compras Agosto',
      actor: owner,
      role: 'viewer',
    });
    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const adminDb = adminContext.firestore() as unknown as Firestore;
      const adminSnapshot = await getDoc(doc(adminDb, `invitations/${created.invitation.id}`));
      const persistedInvitation: unknown = adminSnapshot.data();
      expect(persistedInvitation).toMatchObject({ tokenHash: created.invitation.id });
      expect(JSON.stringify(persistedInvitation)).not.toContain(created.token);
    });

    await testEnvironment.clearFirestore();
    await seedList({ 'editor-b': 'editor', 'viewer-c': 'viewer' });
    await ownerRepository.removeMember({
      listId: 'list-a',
      actor: owner,
      actorRole: 'owner',
      member: {
        uid: 'editor-b',
        role: 'editor',
        joinedAt: FIXED_TIME,
        displayNameSnapshot: 'editor-b',
      },
    });
    expect((await getDoc(doc(ownerDb, 'lists/list-a/members/editor-b'))).exists()).toBe(false);

    const viewer = actor('viewer-c', 'viewer@example.com', 'Viewer');
    const viewerRepository = new FirestoreSharingRepository(
      firestore(viewer.uid, viewer.email ?? ''),
      viewer.uid,
    );
    await viewerRepository.leaveList({
      listId: 'list-a',
      actor: viewer,
      actorRole: 'viewer',
      member: {
        uid: viewer.uid,
        role: 'viewer',
        joinedAt: FIXED_TIME,
        displayNameSnapshot: 'viewer-c',
      },
    });
    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const adminDb = adminContext.firestore() as unknown as Firestore;
      expect((await getDoc(doc(adminDb, 'lists/list-a/members/viewer-c'))).exists()).toBe(false);
    });
  });
});
