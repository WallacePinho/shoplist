import { vi } from 'vitest';

import type { DomainTimestamp, Invitation, ListActivity, ListMember } from '@/shared/types';

import type { SharingRepository } from '../application';
import type { SharingActor } from '../domain';

export function sharingTestTimestamp(milliseconds = 1_775_995_200_000): DomainTimestamp {
  return {
    seconds: Math.floor(milliseconds / 1_000),
    nanoseconds: 0,
    toDate: () => new Date(milliseconds),
    toMillis: () => milliseconds,
  };
}

export function sharingTestActor(overrides: Partial<SharingActor> = {}): SharingActor {
  return {
    uid: 'owner-a',
    displayName: 'Wallace Silva',
    email: 'owner@example.com',
    emailVerified: true,
    photoURL: null,
    ...overrides,
  };
}

export function sharingTestMember(overrides: Partial<ListMember> = {}): ListMember {
  return {
    uid: 'owner-a',
    role: 'owner',
    joinedAt: sharingTestTimestamp(),
    displayNameSnapshot: 'Wallace Silva',
    photoURLSnapshot: null,
    ...overrides,
  };
}

export function sharingTestInvitation(overrides: Partial<Invitation> = {}): Invitation {
  return {
    id: 'invitation-a',
    listId: 'list-a',
    listNameSnapshot: 'Compras Agosto',
    type: 'email',
    role: 'editor',
    invitedBy: 'owner-a',
    inviterNameSnapshot: 'Wallace Silva',
    inviteeEmailNormalized: 'bel@example.com',
    status: 'pending',
    expiresAt: sharingTestTimestamp(Date.now() + 86_400_000),
    createdAt: sharingTestTimestamp(),
    respondedAt: null,
    respondedBy: null,
    revokedAt: null,
    revokedBy: null,
    ...overrides,
  } as Invitation;
}

export function sharingTestActivity(overrides: Partial<ListActivity> = {}): ListActivity {
  return {
    id: 'activity-a',
    listId: 'list-a',
    type: 'item_added',
    actorUid: 'owner-a',
    actorNameSnapshot: 'Wallace Silva',
    itemId: 'rice',
    itemNameSnapshot: 'Arroz',
    createdAt: sharingTestTimestamp(),
    ...overrides,
  };
}

export function createSharingRepositoryStub(
  overrides: Partial<SharingRepository> = {},
): SharingRepository {
  const repository: SharingRepository = {
    watchMembers: vi.fn<SharingRepository['watchMembers']>((_listId, _actorUid, observer) => {
      observer.next({ members: [], fromCache: false, hasPendingWrites: false });
      return () => undefined;
    }),
    watchPendingEmailInvitations: vi.fn<SharingRepository['watchPendingEmailInvitations']>(
      (_actor, observer) => {
        observer.next({ invitations: [], fromCache: false, hasPendingWrites: false });
        return () => undefined;
      },
    ),
    watchOutgoingInvitations: vi.fn<SharingRepository['watchOutgoingInvitations']>(
      (_listId, _actorUid, observer) => {
        observer.next({ invitations: [], fromCache: false, hasPendingWrites: false });
        return () => undefined;
      },
    ),
    getInvitation: vi.fn<SharingRepository['getInvitation']>(() => Promise.resolve(null)),
    createEmailInvitation: vi.fn<SharingRepository['createEmailInvitation']>((request) =>
      Promise.resolve(
        sharingTestInvitation({
          inviteeEmailNormalized: request.inviteeEmail,
          listId: request.listId,
          listNameSnapshot: request.listName,
          role: request.role,
        }),
      ),
    ),
    createLinkInvitation: vi.fn<SharingRepository['createLinkInvitation']>((request) =>
      Promise.resolve({
        invitation: sharingTestInvitation({
          id: 'a'.repeat(64),
          type: 'link',
          tokenHash: 'a'.repeat(64),
          listId: request.listId,
          listNameSnapshot: request.listName,
          role: request.role,
        }) as Invitation & { type: 'link' },
        token: 'A'.repeat(43),
      }),
    ),
    acceptInvitation: vi.fn<SharingRepository['acceptInvitation']>(() => Promise.resolve('list-a')),
    declineInvitation: vi.fn<SharingRepository['declineInvitation']>(() => Promise.resolve()),
    revokeInvitation: vi.fn<SharingRepository['revokeInvitation']>(() => Promise.resolve()),
    expireInvitation: vi.fn<SharingRepository['expireInvitation']>(() => Promise.resolve()),
    changeMemberRole: vi.fn<SharingRepository['changeMemberRole']>(() => Promise.resolve()),
    removeMember: vi.fn<SharingRepository['removeMember']>(() => Promise.resolve()),
    leaveList: vi.fn<SharingRepository['leaveList']>(() => Promise.resolve()),
    watchRecentActivity: vi.fn<SharingRepository['watchRecentActivity']>(
      (_listId, _actorUid, _pageSize, observer) => {
        observer.next({
          activities: [],
          nextCursor: null,
          hasMore: false,
          fromCache: false,
          hasPendingWrites: false,
        });
        return () => undefined;
      },
    ),
    loadOlderActivity: vi.fn<SharingRepository['loadOlderActivity']>(() =>
      Promise.resolve({
        activities: [],
        nextCursor: null,
        hasMore: false,
        fromCache: false,
        hasPendingWrites: false,
      }),
    ),
    appendActivity: vi.fn<SharingRepository['appendActivity']>((request) =>
      Promise.resolve(
        sharingTestActivity({
          listId: request.listId,
          actorUid: request.actor.uid,
          type: request.type,
        }),
      ),
    ),
    purgeExpiredActivity: vi.fn<SharingRepository['purgeExpiredActivity']>(() =>
      Promise.resolve(0),
    ),
    listMembersOnce: vi.fn<SharingRepository['listMembersOnce']>(() => Promise.resolve([])),
  };
  return Object.assign(repository, overrides);
}
