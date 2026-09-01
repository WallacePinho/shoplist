import { Timestamp } from 'firebase/firestore';

import { invitationDocumentSchema, listActivityDocumentSchema } from './sharingSchemas';

const now = Timestamp.fromDate(new Date('2026-08-15T12:00:00.000Z'));

function invitationBase() {
  return {
    id: 'invite-a',
    listId: 'list-a',
    listNameSnapshot: 'Compras Agosto',
    role: 'editor' as const,
    invitedBy: 'owner-a',
    inviterNameSnapshot: 'Wallace',
    status: 'pending' as const,
    expiresAt: now,
    createdAt: now,
    respondedAt: null,
    respondedBy: null,
    revokedAt: null,
    revokedBy: null,
  };
}

describe('sharing Firestore schemas', () => {
  it('accepts normalized e-mail and hashed link invitation documents', () => {
    expect(
      invitationDocumentSchema.parse({
        ...invitationBase(),
        type: 'email',
        inviteeEmailNormalized: 'bel@example.com',
      }),
    ).toMatchObject({ type: 'email', inviteeEmailNormalized: 'bel@example.com' });
    expect(
      invitationDocumentSchema.parse({
        ...invitationBase(),
        id: 'a'.repeat(64),
        type: 'link',
        tokenHash: 'a'.repeat(64),
      }),
    ).toMatchObject({ type: 'link', tokenHash: 'a'.repeat(64) });
  });

  it('rejects plain link tokens, unnormalized e-mail and mixed invitation identities', () => {
    expect(
      invitationDocumentSchema.safeParse({
        ...invitationBase(),
        type: 'link',
        tokenHash: 'plain-secret',
      }).success,
    ).toBe(false);
    expect(
      invitationDocumentSchema.safeParse({
        ...invitationBase(),
        type: 'email',
        inviteeEmailNormalized: 'BEL@example.com',
      }).success,
    ).toBe(false);
    expect(
      invitationDocumentSchema.safeParse({
        ...invitationBase(),
        type: 'email',
        inviteeEmailNormalized: 'bel@example.com',
        tokenHash: 'a'.repeat(64),
      }).success,
    ).toBe(false);
  });

  it('validates structured, immutable activity snapshots', () => {
    const result = listActivityDocumentSchema.safeParse({
      id: 'activity-a',
      listId: 'list-a',
      type: 'member_added',
      actorUid: 'bel',
      actorNameSnapshot: 'Bel',
      itemId: null,
      itemNameSnapshot: null,
      memberUid: 'bel',
      memberNameSnapshot: 'Bel',
      metadata: { invitationId: 'invite-a', role: 'editor' },
      createdAt: now,
      expiresAt: now,
    });
    expect(result.success).toBe(true);
  });
});
