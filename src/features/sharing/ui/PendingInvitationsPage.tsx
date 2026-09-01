import { Badge, Box, Button, Flex, HStack, Stack, Text } from '@chakra-ui/react';
import { MailCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { Invitation } from '@/shared/types';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/shared/components';
import { formatDatePtBr, mapErrorToMessage } from '@/shared/utils';
import { useSyncSource } from '@/features/sync';

import { ROLE_LABELS, sharingErrorMessage } from '../domain';
import { useSharingFeature } from './SharingFeatureContext';
import { sharingToaster } from './sharingToaster';
import { usePendingEmailInvitations } from './useSharingData';

export interface PendingInvitationsPageProps {
  readonly onAccepted?: (listId: string) => void;
}

function errorMessage(error: unknown): string {
  return sharingErrorMessage(error) ?? mapErrorToMessage(error);
}

export function PendingInvitationsPage({ onAccepted }: PendingInvitationsPageProps) {
  const { actor, repository } = useSharingFeature();
  const invitations = usePendingEmailInvitations();
  useSyncSource('sharing:pending-invitations', invitations, !invitations.loading);
  const [busyId, setBusyId] = useState<string | null>(null);
  const expiringIds = useRef(new Set<string>());

  useEffect(() => {
    const now = Date.now();
    for (const invitation of invitations.value) {
      if (
        invitation.expiresAt !== null &&
        invitation.expiresAt !== undefined &&
        invitation.expiresAt.toMillis() <= now &&
        !expiringIds.current.has(invitation.id)
      ) {
        expiringIds.current.add(invitation.id);
        void repository
          .expireInvitation({ invitationId: invitation.id, actor })
          .catch(() => expiringIds.current.delete(invitation.id));
      }
    }
  }, [actor, invitations.value, repository]);

  const respond = async (invitation: Invitation, response: 'accept' | 'decline') => {
    setBusyId(invitation.id);
    try {
      if (response === 'accept') {
        const listId = await repository.acceptInvitation({
          invitationId: invitation.id,
          actor,
        });
        sharingToaster.create({ title: 'Convite aceito.', type: 'success' });
        onAccepted?.(listId);
      } else {
        await repository.declineInvitation({ invitationId: invitation.id, actor });
        sharingToaster.create({ title: 'Convite recusado.', type: 'success' });
      }
    } catch (error: unknown) {
      sharingToaster.create({ title: errorMessage(error), type: 'error' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Box>
      <PageHeader
        description="Convites enviados exatamente para o e-mail confirmado da sua conta."
        title="Convites"
      />

      {!actor.emailVerified ? (
        <Box
          bg="app.warningSubtle"
          borderColor="app.warning"
          borderRadius="panel"
          borderWidth="1px"
          mb="6"
          p="4"
          role="status"
        >
          <Text fontWeight="semibold">Confirme seu e-mail para ver convites.</Text>
          <Text color="app.muted" fontSize="sm">
            Essa confirmação impede que outra pessoa aceite um convite destinado a você.
          </Text>
        </Box>
      ) : null}

      {invitations.loading ? <LoadingState label="Carregando convites" rows={3} /> : null}
      {invitations.error !== null ? (
        <ErrorState onRetry={invitations.retry} title="Não foi possível carregar os convites" />
      ) : null}
      {!invitations.loading && invitations.error === null && invitations.value.length === 0 ? (
        <EmptyState
          description="Quando alguém convidar seu e-mail, o acesso aparecerá aqui."
          icon={MailCheck}
          title="Nenhum convite pendente"
        />
      ) : null}

      <Stack gap="4">
        {invitations.value.map((invitation) => {
          const expired =
            invitation.expiresAt !== null &&
            invitation.expiresAt !== undefined &&
            invitation.expiresAt.toMillis() <= Date.now();
          return (
            <Stack
              bg="app.surface"
              borderColor="app.border"
              borderRadius="panel"
              borderWidth="1px"
              gap="4"
              key={invitation.id}
              p={{ base: '4', md: '5' }}
            >
              <Flex align="flex-start" gap="3" justify="space-between">
                <Box>
                  <Text color="app.text" fontSize="lg" fontWeight="semibold">
                    {invitation.listNameSnapshot}
                  </Text>
                  <Text color="app.muted" fontSize="sm">
                    {invitation.inviterNameSnapshot?.trim() || 'Uma pessoa'} convidou você.
                  </Text>
                </Box>
                <Badge colorPalette={invitation.role === 'editor' ? 'teal' : 'gray'}>
                  {ROLE_LABELS[invitation.role]}
                </Badge>
              </Flex>
              <Text color="app.muted" fontSize="xs">
                {expired
                  ? 'Este convite expirou.'
                  : `Válido até ${invitation.expiresAt ? formatDatePtBr(invitation.expiresAt) : 'a data informada'}.`}
              </Text>
              <HStack justify="flex-end">
                <Button
                  disabled={expired || busyId !== null}
                  onClick={() => void respond(invitation, 'decline')}
                  variant="ghost"
                >
                  Recusar
                </Button>
                <Button
                  colorPalette="teal"
                  disabled={expired || (busyId !== null && busyId !== invitation.id)}
                  loading={busyId === invitation.id}
                  loadingText="Aceitando..."
                  onClick={() => void respond(invitation, 'accept')}
                >
                  Aceitar
                </Button>
              </HStack>
            </Stack>
          );
        })}
      </Stack>
    </Box>
  );
}
