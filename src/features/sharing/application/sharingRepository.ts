import type { ActivityType, Invitation, JsonValue, ListActivity, ListMember } from '@/shared/types';

import type {
  ActivityCursor,
  ActivityPage,
  CreatedLinkInvitation,
  CreateEmailInvitationRequest,
  CreateLinkInvitationRequest,
  InvitationMutationRequest,
  InvitationsSnapshot,
  MemberRemovalRequest,
  MemberRoleMutationRequest,
  MembersSnapshot,
  SharingActor,
} from '../domain';

export type SharingUnsubscribe = () => void;

export interface SharingObserver<T> {
  readonly next: (value: T) => void;
  readonly error: (error: unknown) => void;
}

export interface AppendActivityRequest {
  readonly listId: string;
  readonly actor: SharingActor;
  readonly type: ActivityType;
  readonly itemId?: string | null;
  readonly itemNameSnapshot?: string | null;
  readonly memberUid?: string | null;
  readonly memberNameSnapshot?: string | null;
  readonly metadata?: Readonly<Record<string, JsonValue>>;
}

export interface SharingRepository {
  watchMembers(
    listId: string,
    actorUid: string,
    observer: SharingObserver<MembersSnapshot>,
  ): SharingUnsubscribe;
  watchPendingEmailInvitations(
    actor: SharingActor,
    observer: SharingObserver<InvitationsSnapshot>,
  ): SharingUnsubscribe;
  watchOutgoingInvitations(
    listId: string,
    actorUid: string,
    observer: SharingObserver<InvitationsSnapshot>,
  ): SharingUnsubscribe;

  getInvitation(invitationId: string, actor: SharingActor): Promise<Invitation | null>;
  createEmailInvitation(request: CreateEmailInvitationRequest): Promise<Invitation>;
  createLinkInvitation(request: CreateLinkInvitationRequest): Promise<CreatedLinkInvitation>;
  acceptInvitation(request: InvitationMutationRequest): Promise<string>;
  declineInvitation(request: InvitationMutationRequest): Promise<void>;
  revokeInvitation(request: InvitationMutationRequest): Promise<void>;
  expireInvitation(request: InvitationMutationRequest): Promise<void>;

  changeMemberRole(request: MemberRoleMutationRequest): Promise<void>;
  removeMember(request: MemberRemovalRequest): Promise<void>;
  leaveList(request: MemberRemovalRequest): Promise<void>;

  watchRecentActivity(
    listId: string,
    actorUid: string,
    pageSize: number,
    observer: SharingObserver<ActivityPage>,
  ): SharingUnsubscribe;
  loadOlderActivity(
    listId: string,
    actorUid: string,
    cursor: ActivityCursor,
    pageSize: number,
  ): Promise<ActivityPage>;
  appendActivity(request: AppendActivityRequest): Promise<ListActivity>;
  /** Opportunistic bounded retention cleanup; Security Rules keep it owner-only. */
  purgeExpiredActivity(
    listId: string,
    actorUid: string,
    maximumDocuments?: number,
  ): Promise<number>;

  listMembersOnce(listId: string, actorUid: string): Promise<readonly ListMember[]>;
}
