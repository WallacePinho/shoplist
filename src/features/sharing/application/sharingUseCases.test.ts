import {
  sharingTestActor,
  sharingTestInvitation,
  sharingTestMember,
  createSharingRepositoryStub,
} from '../testing/sharingTestUtils';
import type { SharingRepository } from './sharingRepository';
import {
  createSecureLinkInvitation,
  inviteMemberByEmail,
  leaveSharedList,
  removeListMember,
  updateMemberRole,
} from './sharingUseCases';

describe('sharing use cases', () => {
  it('normalizes e-mail before inviting and rejects self-invitation', async () => {
    const createEmailInvitation = vi.fn<SharingRepository['createEmailInvitation']>((request) =>
      Promise.resolve(sharingTestInvitation({ inviteeEmailNormalized: request.inviteeEmail })),
    );
    const repository = createSharingRepositoryStub({ createEmailInvitation });
    const actor = sharingTestActor();
    await inviteMemberByEmail(repository, {
      listId: 'list-a',
      listName: 'Compras',
      actor,
      actorRole: 'owner',
      inviteeEmail: ' BEL@Example.COM ',
      role: 'editor',
    });
    expect(createEmailInvitation).toHaveBeenCalledWith(
      expect.objectContaining({ inviteeEmail: 'bel@example.com' }),
    );

    await expect(
      inviteMemberByEmail(repository, {
        listId: 'list-a',
        listName: 'Compras',
        actor,
        actorRole: 'owner',
        inviteeEmail: 'OWNER@example.com',
        role: 'viewer',
      }),
    ).rejects.toMatchObject({ code: 'self_invitation' });
  });

  it('blocks editor/viewer from owner-only membership operations', async () => {
    const repository = createSharingRepositoryStub();
    const actor = sharingTestActor({ uid: 'editor-b' });
    const member = sharingTestMember({ uid: 'viewer-c', role: 'viewer' });
    await expect(
      createSecureLinkInvitation(repository, {
        listId: 'list-a',
        listName: 'Compras',
        actor,
        actorRole: 'editor',
        role: 'viewer',
      }),
    ).rejects.toMatchObject({ code: 'permission_denied' });
    await expect(
      updateMemberRole(repository, {
        listId: 'list-a',
        actor,
        actorRole: 'editor',
        member,
        role: 'editor',
      }),
    ).rejects.toMatchObject({ code: 'permission_denied' });
    await expect(
      removeListMember(repository, {
        listId: 'list-a',
        actor,
        actorRole: 'viewer',
        member,
      }),
    ).rejects.toMatchObject({ code: 'permission_denied' });
  });

  it('allows a non-owner to leave only through their own membership', async () => {
    const leaveList = vi.fn<SharingRepository['leaveList']>(() => Promise.resolve());
    const repository = createSharingRepositoryStub({ leaveList });
    const actor = sharingTestActor({ uid: 'editor-b' });
    const ownMember = sharingTestMember({ uid: 'editor-b', role: 'editor' });
    await leaveSharedList(repository, {
      listId: 'list-a',
      actor,
      actorRole: 'editor',
      member: ownMember,
    });
    expect(leaveList).toHaveBeenCalledOnce();
    await expect(
      leaveSharedList(repository, {
        listId: 'list-a',
        actor,
        actorRole: 'owner',
        member: sharingTestMember(),
      }),
    ).rejects.toMatchObject({ code: 'owner_cannot_leave' });
  });
});
