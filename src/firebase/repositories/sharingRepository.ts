import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type CollectionReference,
  type Firestore,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';

import type {
  AppendActivityRequest,
  SharingObserver,
  SharingRepository,
  SharingUnsubscribe,
} from '@/features/sharing/application';
import {
  generateInvitationToken,
  hashInvitationToken,
  SharingError,
  type ActivityCursor,
  type ActivityPage,
  type CreatedLinkInvitation,
  type CreateEmailInvitationRequest,
  type CreateLinkInvitationRequest,
  type InvitationMutationRequest,
  type InvitationsSnapshot,
  type MemberRemovalRequest,
  type MemberRoleMutationRequest,
  type MembersSnapshot,
  type SharingActor,
} from '@/features/sharing/domain';
import type { Invitation, ListActivity, ListMember } from '@/shared/types';
import { normalizeEmail } from '@/shared/utils';
import { entityIdSchema, normalizedEmailSchema } from '@/shared/validation';

import {
  invitationConverter,
  listActivityConverter,
  listMemberConverter,
  type PersistedInvitation,
  type PersistedListActivity,
  type PersistedListMember,
} from '../converters';
import { firestorePaths } from './paths';

const INVITATION_LIFETIME_MILLISECONDS = 7 * 24 * 60 * 60 * 1_000;
const ACTIVITY_RETENTION_MILLISECONDS = 90 * 24 * 60 * 60 * 1_000;
const MAX_PAGE_SIZE = 100;

function validatePageSize(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > MAX_PAGE_SIZE) {
    throw new RangeError(`O tamanho da página deve estar entre 1 e ${MAX_PAGE_SIZE}.`);
  }
  return value;
}

function snapshotMetadata(snapshot: {
  readonly metadata: { readonly fromCache: boolean; readonly hasPendingWrites: boolean };
}) {
  return {
    fromCache: snapshot.metadata.fromCache,
    hasPendingWrites: snapshot.metadata.hasPendingWrites,
  };
}

function invitationExpiration(now = Date.now()): Timestamp {
  return Timestamp.fromMillis(now + INVITATION_LIFETIME_MILLISECONDS);
}

function activityExpiration(now = Date.now()): Timestamp {
  return Timestamp.fromMillis(now + ACTIVITY_RETENTION_MILLISECONDS);
}

function invitationAuditData(): DocumentData {
  return {
    status: 'pending',
    expiresAt: invitationExpiration(),
    createdAt: serverTimestamp(),
    respondedAt: null,
    respondedBy: null,
    revokedAt: null,
    revokedBy: null,
  };
}

function memberDocumentData(actor: SharingActor, invitation: PersistedInvitation): DocumentData {
  return {
    uid: actor.uid,
    role: invitation.role,
    joinedAt: serverTimestamp(),
    invitedBy: invitation.invitedBy,
    invitationId: invitation.id,
    displayNameSnapshot: actor.displayName,
    photoURLSnapshot: actor.photoURL,
  };
}

function activityDocumentData(request: AppendActivityRequest): DocumentData {
  return {
    listId: request.listId,
    type: request.type,
    actorUid: request.actor.uid,
    actorNameSnapshot: request.actor.displayName,
    itemId: request.itemId ?? null,
    itemNameSnapshot: request.itemNameSnapshot ?? null,
    memberUid: request.memberUid ?? null,
    memberNameSnapshot: request.memberNameSnapshot ?? null,
    metadata: request.metadata ?? {},
    createdAt: serverTimestamp(),
    expiresAt: activityExpiration(),
  };
}

function activityPageFromSnapshots(
  snapshots: readonly QueryDocumentSnapshot<PersistedListActivity>[],
  pageSize: number,
  metadata: { readonly fromCache: boolean; readonly hasPendingWrites: boolean },
): ActivityPage {
  const activities = snapshots.slice(0, pageSize).map((snapshot) => snapshot.data());
  const last = activities.at(-1);
  return {
    activities,
    hasMore: snapshots.length > pageSize,
    nextCursor: last === undefined ? null : { id: last.id, createdAt: last.createdAt },
    ...metadata,
  };
}

export class FirestoreSharingRepository implements SharingRepository {
  constructor(
    private readonly firestore: Firestore,
    private readonly authenticatedUid: string,
  ) {
    entityIdSchema.parse(authenticatedUid);
  }

  watchMembers(
    listId: string,
    actorUid: string,
    observer: SharingObserver<MembersSnapshot>,
  ): SharingUnsubscribe {
    this.assertActorUid(actorUid);
    const membersQuery = query(
      this.membersCollection(listId),
      orderBy('joinedAt', 'asc'),
      orderBy(documentId(), 'asc'),
    );
    return onSnapshot(
      membersQuery,
      { includeMetadataChanges: true },
      (snapshot) =>
        observer.next({
          members: snapshot.docs.map((entry) => entry.data()),
          ...snapshotMetadata(snapshot),
        }),
      (error) => observer.error(error),
    );
  }

  watchPendingEmailInvitations(
    actor: SharingActor,
    observer: SharingObserver<InvitationsSnapshot>,
  ): SharingUnsubscribe {
    this.assertActor(actor);
    if (!actor.emailVerified || actor.email === null) {
      observer.next({
        invitations: [],
        fromCache: false,
        hasPendingWrites: false,
      });
      return () => undefined;
    }
    const email = normalizedEmailSchema.parse(actor.email);
    const invitationsQuery = query(
      this.invitationsCollection(),
      where('type', '==', 'email'),
      where('inviteeEmailNormalized', '==', email),
      where('status', '==', 'pending'),
      orderBy('createdAt', 'desc'),
    );
    return this.watchInvitationsQuery(invitationsQuery, observer);
  }

  watchOutgoingInvitations(
    listId: string,
    actorUid: string,
    observer: SharingObserver<InvitationsSnapshot>,
  ): SharingUnsubscribe {
    this.assertActorUid(actorUid);
    const parsedListId = entityIdSchema.parse(listId);
    const invitationsQuery = query(
      this.invitationsCollection(),
      where('invitedBy', '==', actorUid),
      where('listId', '==', parsedListId),
      where('status', '==', 'pending'),
      orderBy('createdAt', 'desc'),
    );
    return this.watchInvitationsQuery(invitationsQuery, observer);
  }

  async getInvitation(invitationId: string, actor: SharingActor): Promise<Invitation | null> {
    this.assertActor(actor);
    const snapshot = await getDoc(this.invitationReference(invitationId));
    return snapshot.exists() ? snapshot.data() : null;
  }

  async createEmailInvitation(request: CreateEmailInvitationRequest): Promise<Invitation> {
    this.assertActor(request.actor);
    const listId = entityIdSchema.parse(request.listId);
    const inviteeEmailNormalized = normalizedEmailSchema.parse(request.inviteeEmail);
    if (
      request.actor.email !== null &&
      normalizeEmail(request.actor.email) === inviteeEmailNormalized
    ) {
      throw new SharingError('self_invitation');
    }
    const rawReference = doc(collection(this.firestore, firestorePaths.invitations));
    await setDoc(rawReference, {
      listId,
      listNameSnapshot: request.listName.trim(),
      type: 'email',
      role: request.role,
      invitedBy: request.actor.uid,
      inviterNameSnapshot: request.actor.displayName,
      inviteeEmailNormalized,
      ...invitationAuditData(),
    });
    return this.readRequiredInvitation(rawReference.withConverter(invitationConverter));
  }

  async createLinkInvitation(request: CreateLinkInvitationRequest): Promise<CreatedLinkInvitation> {
    this.assertActor(request.actor);
    const token = generateInvitationToken();
    const tokenHash = await hashInvitationToken(token);
    const rawReference = doc(this.firestore, firestorePaths.invitation(tokenHash));
    await setDoc(rawReference, {
      listId: entityIdSchema.parse(request.listId),
      listNameSnapshot: request.listName.trim(),
      type: 'link',
      role: request.role,
      invitedBy: request.actor.uid,
      inviterNameSnapshot: request.actor.displayName,
      tokenHash,
      ...invitationAuditData(),
    });
    const invitation = await this.readRequiredInvitation(
      rawReference.withConverter(invitationConverter),
    );
    if (invitation.type !== 'link') throw new SharingError('invitation_not_found');
    return { invitation, token };
  }

  async acceptInvitation(request: InvitationMutationRequest): Promise<string> {
    this.assertActor(request.actor);
    const invitationReference = this.invitationReference(request.invitationId);
    return runTransaction(this.firestore, async (transaction) => {
      const snapshot = await transaction.get(invitationReference);
      if (!snapshot.exists()) throw new SharingError('invitation_not_found');
      const invitation = snapshot.data();
      this.assertInvitationRecipient(invitation, request.actor);
      this.assertInvitationPending(invitation);

      const memberReference = doc(
        this.firestore,
        `${firestorePaths.listMembers(invitation.listId)}/${request.actor.uid}`,
      );
      const activityReference = doc(
        collection(this.firestore, firestorePaths.activity(invitation.listId)),
      );
      transaction.update(invitationReference, {
        status: 'accepted',
        respondedAt: serverTimestamp(),
        respondedBy: request.actor.uid,
      });
      transaction.set(memberReference, memberDocumentData(request.actor, invitation));
      transaction.set(
        activityReference,
        activityDocumentData({
          listId: invitation.listId,
          actor: request.actor,
          type: 'member_added',
          memberUid: request.actor.uid,
          memberNameSnapshot: request.actor.displayName,
          metadata: { invitationId: invitation.id, role: invitation.role },
        }),
      );
      return invitation.listId;
    });
  }

  async declineInvitation(request: InvitationMutationRequest): Promise<void> {
    await this.respondToInvitation(request, 'declined');
  }

  async revokeInvitation(request: InvitationMutationRequest): Promise<void> {
    this.assertActor(request.actor);
    const reference = this.invitationReference(request.invitationId);
    await runTransaction(this.firestore, async (transaction) => {
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists()) throw new SharingError('invitation_not_found');
      this.assertInvitationPending(snapshot.data());
      transaction.update(reference, {
        status: 'revoked',
        revokedAt: serverTimestamp(),
        revokedBy: request.actor.uid,
      });
    });
  }

  async expireInvitation(request: InvitationMutationRequest): Promise<void> {
    this.assertActor(request.actor);
    const reference = this.invitationReference(request.invitationId);
    await runTransaction(this.firestore, async (transaction) => {
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists()) throw new SharingError('invitation_not_found');
      const invitation = snapshot.data();
      this.assertInvitationRecipient(invitation, request.actor);
      if (invitation.status !== 'pending') return;
      if (invitation.expiresAt.toMillis() > Date.now()) return;
      transaction.update(reference, { status: 'expired' });
    });
  }

  async changeMemberRole(request: MemberRoleMutationRequest): Promise<void> {
    this.assertActor(request.actor);
    if (request.actorRole !== 'owner') throw new SharingError('permission_denied');
    await updateDoc(this.memberReference(request.listId, request.memberUid), {
      role: request.role,
    });
  }

  async removeMember(request: MemberRemovalRequest): Promise<void> {
    this.assertActor(request.actor);
    if (request.actorRole !== 'owner' || request.member.role === 'owner') {
      throw new SharingError('permission_denied');
    }
    const batch = writeBatch(this.firestore);
    batch.delete(this.rawMemberReference(request.listId, request.member.uid));
    batch.set(
      doc(collection(this.firestore, firestorePaths.activity(request.listId))),
      activityDocumentData({
        listId: request.listId,
        actor: request.actor,
        type: 'member_removed',
        memberUid: request.member.uid,
        memberNameSnapshot: request.member.displayNameSnapshot,
        metadata: { previousRole: request.member.role, reason: 'removed_by_owner' },
      }),
    );
    await batch.commit();
  }

  async leaveList(request: MemberRemovalRequest): Promise<void> {
    this.assertActor(request.actor);
    if (
      request.actorRole === 'owner' ||
      request.member.role === 'owner' ||
      request.member.uid !== request.actor.uid
    ) {
      throw new SharingError(
        request.actorRole === 'owner' ? 'owner_cannot_leave' : 'permission_denied',
      );
    }
    const batch = writeBatch(this.firestore);
    batch.delete(this.rawMemberReference(request.listId, request.actor.uid));
    batch.set(
      doc(collection(this.firestore, firestorePaths.activity(request.listId))),
      activityDocumentData({
        listId: request.listId,
        actor: request.actor,
        type: 'member_removed',
        memberUid: request.actor.uid,
        memberNameSnapshot: request.member.displayNameSnapshot,
        metadata: { previousRole: request.member.role, reason: 'self_left' },
      }),
    );
    await batch.commit();
  }

  watchRecentActivity(
    listId: string,
    actorUid: string,
    pageSize: number,
    observer: SharingObserver<ActivityPage>,
  ): SharingUnsubscribe {
    this.assertActorUid(actorUid);
    const validatedPageSize = validatePageSize(pageSize);
    const activityQuery = query(
      this.activityCollection(listId),
      orderBy('createdAt', 'desc'),
      orderBy(documentId(), 'desc'),
      limit(validatedPageSize + 1),
    );
    return onSnapshot(
      activityQuery,
      { includeMetadataChanges: true },
      (snapshot) =>
        observer.next(
          activityPageFromSnapshots(snapshot.docs, validatedPageSize, snapshotMetadata(snapshot)),
        ),
      (error) => observer.error(error),
    );
  }

  async loadOlderActivity(
    listId: string,
    actorUid: string,
    cursor: ActivityCursor,
    pageSize: number,
  ): Promise<ActivityPage> {
    this.assertActorUid(actorUid);
    const validatedPageSize = validatePageSize(pageSize);
    const snapshot = await getDocs(
      query(
        this.activityCollection(listId),
        orderBy('createdAt', 'desc'),
        orderBy(documentId(), 'desc'),
        startAfter(cursor.createdAt, cursor.id),
        limit(validatedPageSize + 1),
      ),
    );
    return activityPageFromSnapshots(snapshot.docs, validatedPageSize, snapshotMetadata(snapshot));
  }

  async appendActivity(request: AppendActivityRequest): Promise<ListActivity> {
    this.assertActor(request.actor);
    if (request.type === 'member_added' || request.type === 'member_removed') {
      throw new SharingError('permission_denied');
    }
    const rawReference = doc(collection(this.firestore, firestorePaths.activity(request.listId)));
    await setDoc(rawReference, activityDocumentData(request));
    const snapshot = await getDoc(rawReference.withConverter(listActivityConverter));
    if (!snapshot.exists()) throw new SharingError('invitation_not_found');
    return snapshot.data();
  }

  async purgeExpiredActivity(
    listId: string,
    actorUid: string,
    maximumDocuments = 50,
  ): Promise<number> {
    this.assertActorUid(actorUid);
    const pageSize = validatePageSize(maximumDocuments);
    const snapshot = await getDocs(
      query(
        this.activityCollection(listId),
        where('expiresAt', '<=', Timestamp.now()),
        orderBy('expiresAt', 'asc'),
        limit(pageSize),
      ),
    );
    if (snapshot.empty) return 0;
    const batch = writeBatch(this.firestore);
    for (const entry of snapshot.docs) batch.delete(entry.ref);
    await batch.commit();
    return snapshot.size;
  }

  async listMembersOnce(listId: string, actorUid: string): Promise<readonly ListMember[]> {
    this.assertActorUid(actorUid);
    const snapshot = await getDocs(
      query(
        this.membersCollection(listId),
        orderBy('joinedAt', 'asc'),
        orderBy(documentId(), 'asc'),
      ),
    );
    return snapshot.docs.map((entry) => entry.data());
  }

  private async respondToInvitation(
    request: InvitationMutationRequest,
    status: 'declined',
  ): Promise<void> {
    this.assertActor(request.actor);
    const reference = this.invitationReference(request.invitationId);
    await runTransaction(this.firestore, async (transaction) => {
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists()) throw new SharingError('invitation_not_found');
      const invitation = snapshot.data();
      this.assertInvitationRecipient(invitation, request.actor);
      this.assertInvitationPending(invitation);
      transaction.update(reference, {
        status,
        respondedAt: serverTimestamp(),
        respondedBy: request.actor.uid,
      });
    });
  }

  private assertInvitationRecipient(invitation: PersistedInvitation, actor: SharingActor): void {
    if (invitation.type === 'link') return;
    if (!actor.emailVerified || actor.email === null) {
      throw new SharingError('email_not_verified');
    }
    if (normalizeEmail(actor.email) !== invitation.inviteeEmailNormalized) {
      throw new SharingError('invitation_recipient_mismatch');
    }
  }

  private assertInvitationPending(invitation: PersistedInvitation): void {
    if (invitation.status !== 'pending') throw new SharingError('invitation_not_pending');
    if (invitation.expiresAt.toMillis() <= Date.now()) {
      throw new SharingError('invitation_expired');
    }
  }

  private assertActor(actor: SharingActor): void {
    this.assertActorUid(actor.uid);
  }

  private assertActorUid(actorUid: string): void {
    if (entityIdSchema.parse(actorUid) !== this.authenticatedUid) {
      throw new SharingError('permission_denied');
    }
  }

  private invitationsCollection(): CollectionReference<PersistedInvitation> {
    return collection(this.firestore, firestorePaths.invitations).withConverter(
      invitationConverter,
    );
  }

  private invitationReference(invitationId: string): DocumentReference<PersistedInvitation> {
    return doc(
      this.firestore,
      firestorePaths.invitation(entityIdSchema.parse(invitationId)),
    ).withConverter(invitationConverter);
  }

  private membersCollection(listId: string): CollectionReference<PersistedListMember> {
    return collection(
      this.firestore,
      firestorePaths.listMembers(entityIdSchema.parse(listId)),
    ).withConverter(listMemberConverter);
  }

  private memberReference(
    listId: string,
    memberUid: string,
  ): DocumentReference<PersistedListMember> {
    return doc(
      this.firestore,
      `${firestorePaths.listMembers(entityIdSchema.parse(listId))}/${entityIdSchema.parse(memberUid)}`,
    ).withConverter(listMemberConverter);
  }

  private rawMemberReference(listId: string, memberUid: string): DocumentReference<DocumentData> {
    return doc(
      this.firestore,
      `${firestorePaths.listMembers(entityIdSchema.parse(listId))}/${entityIdSchema.parse(memberUid)}`,
    );
  }

  private activityCollection(listId: string): CollectionReference<PersistedListActivity> {
    return collection(
      this.firestore,
      firestorePaths.activity(entityIdSchema.parse(listId)),
    ).withConverter(listActivityConverter);
  }

  private watchInvitationsQuery(
    invitationsQuery: Query<PersistedInvitation>,
    observer: SharingObserver<InvitationsSnapshot>,
  ): SharingUnsubscribe {
    return onSnapshot(
      invitationsQuery,
      { includeMetadataChanges: true },
      (snapshot) =>
        observer.next({
          invitations: snapshot.docs.map((entry) => entry.data()),
          ...snapshotMetadata(snapshot),
        }),
      (error) => observer.error(error),
    );
  }

  private async readRequiredInvitation(
    reference: DocumentReference<PersistedInvitation>,
  ): Promise<PersistedInvitation> {
    const snapshot = await getDoc(reference);
    if (!snapshot.exists()) throw new SharingError('invitation_not_found');
    return snapshot.data();
  }
}
