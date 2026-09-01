import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';

import { UiProvider } from '@/app/providers';
import type { Invitation } from '@/shared/types';

import type { SharingRepository } from '../application';
import {
  createSharingRepositoryStub,
  sharingTestActor,
  sharingTestInvitation,
  sharingTestMember,
} from '../testing/sharingTestUtils';
import { InvitationLinkPage } from './InvitationLinkPage';
import { ListMemberIndicator } from './ListMemberIndicator';
import { MembersPage } from './MembersPage';
import { PendingInvitationsPage } from './PendingInvitationsPage';
import { SharingFeatureProvider } from './SharingFeatureProvider';
import { sharingToaster } from './sharingToaster';

function renderSharing(repository: SharingRepository, children: ReactNode) {
  return render(
    <UiProvider>
      <SharingFeatureProvider actor={sharingTestActor()} repository={repository}>
        {children}
      </SharingFeatureProvider>
    </UiProvider>,
  );
}

afterEach(() => {
  act(() => sharingToaster.remove());
  window.history.replaceState(null, '', '/');
});

describe('sharing UI flows', () => {
  it('shows shared-list members discreetly with initials in the list header signal', async () => {
    const owner = sharingTestMember();
    const editor = sharingTestMember({
      uid: 'editor-b',
      role: 'editor',
      displayNameSnapshot: 'Bel Souza',
    });
    const repository = createSharingRepositoryStub({
      watchMembers: (_listId, _actorUid, observer) => {
        observer.next({ members: [owner, editor], fromCache: false, hasPendingWrites: false });
        return () => undefined;
      },
    });

    renderSharing(repository, <ListMemberIndicator listId="list-a" />);

    expect(await screen.findByText('2 pessoas')).toBeInTheDocument();
    expect(screen.getByLabelText('Compartilhada com Wallace Silva, Bel Souza')).toBeInTheDocument();
    expect(screen.getByText('WS')).toBeInTheDocument();
    expect(screen.getByText('BS')).toBeInTheDocument();
  });

  it('invites a normalized e-mail, changes a role and confirms member removal', async () => {
    const user = userEvent.setup();
    const owner = sharingTestMember();
    const editor = sharingTestMember({
      uid: 'editor-b',
      role: 'editor',
      displayNameSnapshot: 'Bel Souza',
    });
    const createEmailInvitation = vi.fn<SharingRepository['createEmailInvitation']>((request) =>
      Promise.resolve(sharingTestInvitation({ inviteeEmailNormalized: request.inviteeEmail })),
    );
    const changeMemberRole = vi.fn<SharingRepository['changeMemberRole']>(() => Promise.resolve());
    const removeMember = vi.fn<SharingRepository['removeMember']>(() => Promise.resolve());
    const repository = createSharingRepositoryStub({
      watchMembers: (_listId, _actorUid, observer) => {
        observer.next({ members: [owner, editor], fromCache: false, hasPendingWrites: false });
        return () => undefined;
      },
      createEmailInvitation,
      changeMemberRole,
      removeMember,
    });

    renderSharing(
      repository,
      <MembersPage currentUserRole="owner" listId="list-a" listName="Compras Agosto" />,
    );

    await user.type(screen.getByRole('textbox', { name: 'E-mail' }), ' BEL@Example.COM ');
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Permissão do convite por e-mail' }),
      'viewer',
    );
    await user.click(screen.getByRole('button', { name: 'Enviar convite' }));
    await waitFor(() =>
      expect(createEmailInvitation).toHaveBeenCalledWith(
        expect.objectContaining({ inviteeEmail: 'bel@example.com', role: 'viewer' }),
      ),
    );

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Permissão de Bel Souza' }),
      'viewer',
    );
    await waitFor(() =>
      expect(changeMemberRole).toHaveBeenCalledWith(
        expect.objectContaining({ memberUid: 'editor-b', role: 'viewer' }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Remover Bel Souza' }));
    expect(screen.getByRole('alertdialog', { name: 'Remover membro?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remover acesso' }));
    await waitFor(() => expect(removeMember).toHaveBeenCalledOnce());
    expect(removeMember.mock.calls[0]?.[0].member.uid).toBe('editor-b');
  }, 10_000);

  it('accepts a pending e-mail invitation', async () => {
    const user = userEvent.setup();
    const invitation = sharingTestInvitation();
    const acceptInvitation = vi.fn<SharingRepository['acceptInvitation']>(() =>
      Promise.resolve('list-a'),
    );
    const onAccepted = vi.fn();
    const repository = createSharingRepositoryStub({
      watchPendingEmailInvitations: (_actor, observer) => {
        observer.next({ invitations: [invitation], fromCache: false, hasPendingWrites: false });
        return () => undefined;
      },
      acceptInvitation,
    });
    renderSharing(repository, <PendingInvitationsPage onAccepted={onAccepted} />);

    expect(await screen.findByText('Compras Agosto')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Aceitar' }));
    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledOnce());
    await waitFor(() => expect(onAccepted).toHaveBeenCalledWith('list-a'));
  });

  it('hashes and removes a link token before accepting it', async () => {
    const user = userEvent.setup();
    const token = 'A'.repeat(43);
    const tokenHash = '0f007385b6f9d4b7eeb2748605afe1a984a0a3bfa3f014d09e2a784ce9e5cd1a';
    window.history.replaceState(null, '', `/invite/${token}`);
    const invitation = sharingTestInvitation({
      id: tokenHash,
      type: 'link',
      tokenHash,
    }) as Invitation & { type: 'link' };
    const getInvitation = vi.fn<SharingRepository['getInvitation']>(() =>
      Promise.resolve(invitation),
    );
    const acceptInvitation = vi.fn<SharingRepository['acceptInvitation']>(() =>
      Promise.resolve('list-a'),
    );
    const repository = createSharingRepositoryStub({ getInvitation, acceptInvitation });
    renderSharing(repository, <InvitationLinkPage />);

    expect(await screen.findByText('Compras Agosto')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/invite');
    expect(getInvitation).toHaveBeenCalledWith(
      tokenHash,
      expect.objectContaining({ uid: 'owner-a' }),
    );
    await user.click(screen.getByRole('button', { name: 'Aceitar convite' }));
    await waitFor(() => expect(acceptInvitation).toHaveBeenCalledOnce());
  });
});
