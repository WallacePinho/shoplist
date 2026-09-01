import { Badge, Box, Button, HStack, Stack, Text } from '@chakra-ui/react';
import { Link2Off } from 'lucide-react';
import { useEffect, useState } from 'react';

import type { Invitation } from '@/shared/types';
import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/shared/components';
import { formatDatePtBr, mapErrorToMessage } from '@/shared/utils';

import {
  consumeInvitationTokenFromAddress,
  ROLE_LABELS,
  SharingError,
  sharingErrorMessage,
} from '../domain';
import { useSharingFeature } from './SharingFeatureContext';
import { sharingToaster } from './sharingToaster';

export interface InvitationLinkPageProps {
  readonly onAccepted?: (listId: string) => void;
  readonly onCancelled?: () => void;
}

interface InvitationLoadState {
  readonly loading: boolean;
  readonly invitation: Invitation | null;
  readonly error: unknown;
}

function errorMessage(error: unknown): string {
  return sharingErrorMessage(error) ?? mapErrorToMessage(error);
}

export function InvitationLinkPage({ onAccepted, onCancelled }: InvitationLinkPageProps) {
  const { actor, repository } = useSharingFeature();
  const [state, setState] = useState<InvitationLoadState>({
    loading: true,
    invitation: null,
    error: null,
  });
  const [responding, setResponding] = useState<'accept' | 'decline' | null>(null);

  useEffect(() => {
    let active = true;
    void consumeInvitationTokenFromAddress()
      .then(
        async ({ tokenHash }) => {
          const invitation = await repository.getInvitation(tokenHash, actor);
          if (invitation === null || invitation.type !== 'link') {
            throw new SharingError('invitation_not_found');
          }
          if (active) setState({ loading: false, invitation, error: null });
          if (
            invitation.status === 'pending' &&
            invitation.expiresAt !== null &&
            invitation.expiresAt !== undefined &&
            invitation.expiresAt.toMillis() <= Date.now()
          ) {
            await repository.expireInvitation({ invitationId: invitation.id, actor });
          }
        },
        (error: unknown) => {
          if (active) setState({ loading: false, invitation: null, error });
        },
      )
      .catch((error: unknown) => {
        if (active) setState({ loading: false, invitation: null, error });
      });
    return () => {
      active = false;
    };
  }, [actor, repository]);

  const respond = async (response: 'accept' | 'decline') => {
    if (state.invitation === null) return;
    setResponding(response);
    try {
      if (response === 'accept') {
        const listId = await repository.acceptInvitation({
          invitationId: state.invitation.id,
          actor,
        });
        sharingToaster.create({ title: 'Convite aceito.', type: 'success' });
        onAccepted?.(listId);
      } else {
        await repository.declineInvitation({
          invitationId: state.invitation.id,
          actor,
        });
        sharingToaster.create({ title: 'Convite recusado.', type: 'success' });
        onCancelled?.();
      }
    } catch (error: unknown) {
      sharingToaster.create({ title: errorMessage(error), type: 'error' });
    } finally {
      setResponding(null);
    }
  };

  if (state.loading)
    return <LoadingState label="Validando convite seguro" rows={2} variant="detail" />;
  if (state.error !== null || state.invitation === null) {
    return (
      <ErrorState
        description={errorMessage(state.error)}
        title="Não foi possível abrir este convite"
      />
    );
  }

  const invitation = state.invitation;
  const expired =
    invitation.expiresAt !== null &&
    invitation.expiresAt !== undefined &&
    invitation.expiresAt.toMillis() <= Date.now();
  const unavailable = invitation.status !== 'pending' || expired;

  return (
    <Box maxW="xl" mx="auto">
      <PageHeader title="Convite para uma lista" />
      {unavailable ? (
        <EmptyState
          action={
            onCancelled ? (
              <Button onClick={onCancelled} variant="outline">
                Voltar às listas
              </Button>
            ) : undefined
          }
          description={
            expired
              ? 'A validade de 7 dias terminou. Peça um novo link ao owner.'
              : 'O link já foi aceito, recusado ou revogado e não pode ser reutilizado.'
          }
          icon={Link2Off}
          title={expired ? 'Convite expirado' : 'Convite indisponível'}
        />
      ) : (
        <Stack
          bg="app.surface"
          borderColor="app.border"
          borderRadius="panel"
          borderWidth="1px"
          gap="5"
          p={{ base: '5', md: '7' }}
        >
          <Stack gap="1">
            <Text color="app.text" fontSize="xl" fontWeight="bold">
              {invitation.listNameSnapshot}
            </Text>
            <Text color="app.muted">
              {invitation.inviterNameSnapshot?.trim() || 'Uma pessoa'} convidou você.
            </Text>
          </Stack>
          <HStack justify="space-between">
            <Badge colorPalette={invitation.role === 'editor' ? 'teal' : 'gray'}>
              {ROLE_LABELS[invitation.role]}
            </Badge>
            <Text color="app.muted" fontSize="xs">
              Expira em {invitation.expiresAt ? formatDatePtBr(invitation.expiresAt) : '7 dias'}
            </Text>
          </HStack>
          <Text color="app.muted" fontSize="sm">
            O link não permite ler a lista. O acesso só será liberado para esta conta após o aceite.
          </Text>
          <HStack justify="flex-end">
            <Button
              disabled={responding !== null}
              loading={responding === 'decline'}
              onClick={() => void respond('decline')}
              variant="ghost"
            >
              Recusar
            </Button>
            <Button
              colorPalette="teal"
              disabled={responding !== null && responding !== 'accept'}
              loading={responding === 'accept'}
              loadingText="Aceitando..."
              onClick={() => void respond('accept')}
            >
              Aceitar convite
            </Button>
          </HStack>
        </Stack>
      )}
    </Box>
  );
}
