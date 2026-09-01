import type {
  DomainTimestamp,
  Invitation,
  InvitableListRole,
  ListActivity,
  ListMember,
  ListRole,
} from '@/shared/types';

export interface SharingActor {
  readonly uid: string;
  readonly displayName: string;
  readonly email: string | null;
  readonly emailVerified: boolean;
  readonly photoURL: string | null;
}

export interface SharingSnapshotMetadata {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface MembersSnapshot extends SharingSnapshotMetadata {
  readonly members: readonly ListMember[];
}

export interface InvitationsSnapshot extends SharingSnapshotMetadata {
  readonly invitations: readonly Invitation[];
}

export interface ActivityCursor {
  readonly createdAt: DomainTimestamp;
  readonly id: string;
}

export interface ActivityPage extends SharingSnapshotMetadata {
  readonly activities: readonly ListActivity[];
  readonly nextCursor: ActivityCursor | null;
  readonly hasMore: boolean;
}

export interface CreatedLinkInvitation {
  readonly invitation: Invitation & { readonly type: 'link' };
  /** Kept only in memory and returned once. Firestore receives only its SHA-256 hash. */
  readonly token: string;
}

export interface CreateEmailInvitationRequest {
  readonly listId: string;
  readonly listName: string;
  readonly actor: SharingActor;
  readonly inviteeEmail: string;
  readonly role: InvitableListRole;
}

export interface CreateLinkInvitationRequest {
  readonly listId: string;
  readonly listName: string;
  readonly actor: SharingActor;
  readonly role: InvitableListRole;
}

export interface InvitationMutationRequest {
  readonly invitationId: string;
  readonly actor: SharingActor;
}

export interface MemberRoleMutationRequest {
  readonly listId: string;
  readonly memberUid: string;
  readonly actor: SharingActor;
  readonly actorRole: ListRole;
  readonly role: InvitableListRole;
}

export interface MemberRemovalRequest {
  readonly listId: string;
  readonly member: ListMember;
  readonly actor: SharingActor;
  readonly actorRole: ListRole;
}
