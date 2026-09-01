import type { DomainTimestamp, JsonValue } from './common';

export const LIST_ROLES = ['owner', 'editor', 'viewer'] as const;
export type ListRole = (typeof LIST_ROLES)[number];

export const INVITABLE_LIST_ROLES = ['editor', 'viewer'] as const;
export type InvitableListRole = (typeof INVITABLE_LIST_ROLES)[number];

export interface ListMember {
  uid: string;
  role: ListRole;
  joinedAt: DomainTimestamp;
  invitedBy?: string | null;
  displayNameSnapshot?: string | null;
  photoURLSnapshot?: string | null;
}

export const INVITATION_STATUSES = [
  'pending',
  'accepted',
  'declined',
  'revoked',
  'expired',
] as const;

export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const INVITATION_TYPES = ['email', 'link'] as const;
export type InvitationType = (typeof INVITATION_TYPES)[number];

interface InvitationBase {
  id: string;
  listId: string;
  listNameSnapshot: string;
  role: InvitableListRole;
  invitedBy: string;
  inviterNameSnapshot?: string | null;
  status: InvitationStatus;
  expiresAt?: DomainTimestamp | null;
  createdAt: DomainTimestamp;
  respondedAt?: DomainTimestamp | null;
  respondedBy?: string | null;
  revokedAt?: DomainTimestamp | null;
  revokedBy?: string | null;
}

export interface EmailInvitation extends InvitationBase {
  type: 'email';
  inviteeEmailNormalized: string;
  tokenHash?: never;
}

export interface LinkInvitation extends InvitationBase {
  type: 'link';
  tokenHash: string;
  inviteeEmailNormalized?: never;
}

export type Invitation = EmailInvitation | LinkInvitation;

export const ACTIVITY_TYPES = [
  'item_added',
  'item_updated',
  'item_completed',
  'item_reopened',
  'item_deleted',
  'item_restored',
  'member_added',
  'member_removed',
  'purchase_started',
  'purchase_completed',
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export interface ListActivity {
  id: string;
  listId: string;
  type: ActivityType;
  actorUid: string;
  actorNameSnapshot?: string | null;
  itemId?: string | null;
  itemNameSnapshot?: string | null;
  memberUid?: string | null;
  memberNameSnapshot?: string | null;
  metadata?: Readonly<Record<string, JsonValue>>;
  createdAt: DomainTimestamp;
  /** Activity is collaborative UX, so records may be removed after this instant. */
  expiresAt?: DomainTimestamp | null;
}
