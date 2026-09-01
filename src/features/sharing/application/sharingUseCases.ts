import type { Invitation, InvitableListRole, ListMember, ListRole } from '@/shared/types';
import { normalizeEmail } from '@/shared/utils';
import { normalizedEmailSchema } from '@/shared/validation';

import { SharingError, type CreatedLinkInvitation, type SharingActor } from '../domain';
import type { SharingRepository } from './sharingRepository';

function assertOwner(role: ListRole): void {
  if (role !== 'owner') throw new SharingError('permission_denied');
}

export async function inviteMemberByEmail(
  repository: SharingRepository,
  input: {
    readonly listId: string;
    readonly listName: string;
    readonly actor: SharingActor;
    readonly actorRole: ListRole;
    readonly inviteeEmail: string;
    readonly role: InvitableListRole;
  },
): Promise<Invitation> {
  assertOwner(input.actorRole);
  const inviteeEmail = normalizedEmailSchema.parse(input.inviteeEmail);
  if (input.actor.email !== null && normalizeEmail(input.actor.email) === inviteeEmail) {
    throw new SharingError('self_invitation');
  }
  return repository.createEmailInvitation({ ...input, inviteeEmail });
}

export async function createSecureLinkInvitation(
  repository: SharingRepository,
  input: {
    readonly listId: string;
    readonly listName: string;
    readonly actor: SharingActor;
    readonly actorRole: ListRole;
    readonly role: InvitableListRole;
  },
): Promise<CreatedLinkInvitation> {
  assertOwner(input.actorRole);
  return repository.createLinkInvitation(input);
}

export async function updateMemberRole(
  repository: SharingRepository,
  input: {
    readonly listId: string;
    readonly actor: SharingActor;
    readonly actorRole: ListRole;
    readonly member: ListMember;
    readonly role: InvitableListRole;
  },
): Promise<void> {
  assertOwner(input.actorRole);
  if (input.member.role === 'owner') throw new SharingError('permission_denied');
  await repository.changeMemberRole({
    listId: input.listId,
    actor: input.actor,
    actorRole: input.actorRole,
    memberUid: input.member.uid,
    role: input.role,
  });
}

export async function removeListMember(
  repository: SharingRepository,
  input: {
    readonly listId: string;
    readonly actor: SharingActor;
    readonly actorRole: ListRole;
    readonly member: ListMember;
  },
): Promise<void> {
  assertOwner(input.actorRole);
  if (input.member.role === 'owner') throw new SharingError('permission_denied');
  await repository.removeMember(input);
}

export async function leaveSharedList(
  repository: SharingRepository,
  input: {
    readonly listId: string;
    readonly actor: SharingActor;
    readonly actorRole: ListRole;
    readonly member: ListMember;
  },
): Promise<void> {
  if (input.actorRole === 'owner' || input.member.role === 'owner') {
    throw new SharingError('owner_cannot_leave');
  }
  if (input.member.uid !== input.actor.uid) throw new SharingError('permission_denied');
  await repository.leaveList(input);
}
