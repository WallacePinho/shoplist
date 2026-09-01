import {
  Badge,
  Box,
  Button,
  Field,
  Flex,
  Heading,
  HStack,
  Input,
  NativeSelect,
  Separator,
  Stack,
  Text,
} from '@chakra-ui/react';
import { Link2, Mail, Share2, UserMinus, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import type { Invitation, InvitableListRole, ListMember, ListRole } from '@/shared/types';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from '@/shared/components';
import { formatDatePtBr, mapErrorToMessage } from '@/shared/utils';
import { useSyncSource } from '@/features/sync';
import { normalizedEmailSchema } from '@/shared/validation';

import {
  createSecureLinkInvitation,
  inviteMemberByEmail,
  leaveSharedList,
  removeListMember,
  updateMemberRole,
} from '../application';
import { buildInvitationUrl, memberDisplayName, ROLE_LABELS, sharingErrorMessage } from '../domain';
import { MemberAvatar } from './MemberAvatar';
import { useSharingFeature } from './SharingFeatureContext';
import { sharingToaster } from './sharingToaster';
import { useMembers, useOutgoingInvitations } from './useSharingData';

export interface MembersPageProps {
  readonly listId: string;
  readonly listName: string;
  readonly currentUserRole: ListRole;
  readonly applicationOrigin?: string;
  readonly onLeftList?: () => void;
}

type Confirmation =
  | { readonly kind: 'remove'; readonly member: ListMember }
  | { readonly kind: 'leave'; readonly member: ListMember };

function invitationLabel(invitation: Invitation): string {
  return invitation.type === 'email' ? invitation.inviteeEmailNormalized : 'Convite por link';
}

function friendlyError(error: unknown): string {
  return sharingErrorMessage(error) ?? mapErrorToMessage(error);
}

export function MembersPage({
  applicationOrigin = globalThis.location.origin,
  currentUserRole,
  listId,
  listName,
  onLeftList,
}: MembersPageProps) {
  const { actor, repository } = useSharingFeature();
  const members = useMembers(listId);
  const outgoing = useOutgoingInvitations(listId, currentUserRole === 'owner');
  useSyncSource(`sharing:members:${listId}`, members, !members.loading);
  useSyncSource(
    `sharing:outgoing:${listId}`,
    outgoing,
    currentUserRole === 'owner' && !outgoing.loading,
  );
  const [email, setEmail] = useState('');
  const [emailRole, setEmailRole] = useState<InvitableListRole>('editor');
  const [linkRole, setLinkRole] = useState<InvitableListRole>('viewer');
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const currentMember = useMemo(
    () => members.value.find((member) => member.uid === actor.uid) ?? null,
    [actor.uid, members.value],
  );

  useEffect(() => {
    if (currentUserRole !== 'owner') return;
    void repository.purgeExpiredActivity(listId, actor.uid, 50).catch(() => undefined);
  }, [actor.uid, currentUserRole, listId, repository]);

  const sendEmailInvitation = async () => {
    const parsedEmail = normalizedEmailSchema.safeParse(email);
    if (!parsedEmail.success) {
      setEmailError(parsedEmail.error.issues[0]?.message ?? 'Informe um e-mail válido.');
      return;
    }
    setEmailError(null);
    setBusyAction('email');
    try {
      await inviteMemberByEmail(repository, {
        listId,
        listName,
        actor,
        actorRole: currentUserRole,
        inviteeEmail: parsedEmail.data,
        role: emailRole,
      });
      setEmail('');
      sharingToaster.create({ title: 'Convite enviado.', type: 'success' });
    } catch (error: unknown) {
      setEmailError(friendlyError(error));
    } finally {
      setBusyAction(null);
    }
  };

  const generateLink = async () => {
    setBusyAction('link');
    try {
      const created = await createSecureLinkInvitation(repository, {
        listId,
        listName,
        actor,
        actorRole: currentUserRole,
        role: linkRole,
      });
      setGeneratedLink(buildInvitationUrl(applicationOrigin, created.token));
      sharingToaster.create({ title: 'Link seguro criado.', type: 'success' });
    } catch (error: unknown) {
      sharingToaster.create({
        title: 'Não foi possível criar o link.',
        description: friendlyError(error),
        type: 'error',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const copyGeneratedLink = async () => {
    if (generatedLink === null) return;
    try {
      if (navigator.clipboard === undefined) throw new Error('Clipboard indisponível.');
      await navigator.clipboard.writeText(generatedLink);
      sharingToaster.create({ title: 'Link copiado.', type: 'success' });
    } catch {
      sharingToaster.create({
        title: 'Copie o link manualmente.',
        description: 'Selecione o endereço exibido no campo.',
        type: 'info',
      });
    }
  };

  const changeRole = async (member: ListMember, role: InvitableListRole) => {
    setBusyAction(`role:${member.uid}`);
    try {
      await updateMemberRole(repository, {
        listId,
        actor,
        actorRole: currentUserRole,
        member,
        role,
      });
      sharingToaster.create({ title: 'Permissão atualizada.', type: 'success' });
    } catch (error: unknown) {
      sharingToaster.create({ title: friendlyError(error), type: 'error' });
    } finally {
      setBusyAction(null);
    }
  };

  const revoke = async (invitation: Invitation) => {
    setBusyAction(`revoke:${invitation.id}`);
    try {
      await repository.revokeInvitation({ invitationId: invitation.id, actor });
      sharingToaster.create({ title: 'Convite revogado.', type: 'success' });
    } catch (error: unknown) {
      sharingToaster.create({ title: friendlyError(error), type: 'error' });
    } finally {
      setBusyAction(null);
    }
  };

  const confirmMembershipMutation = async () => {
    if (confirmation === null) return;
    const action = confirmation;
    setBusyAction(`confirm:${action.member.uid}`);
    try {
      if (action.kind === 'remove') {
        await removeListMember(repository, {
          listId,
          actor,
          actorRole: currentUserRole,
          member: action.member,
        });
        sharingToaster.create({ title: 'Pessoa removida da lista.', type: 'success' });
      } else {
        await leaveSharedList(repository, {
          listId,
          actor,
          actorRole: currentUserRole,
          member: action.member,
        });
        sharingToaster.create({ title: 'Você saiu da lista.', type: 'success' });
        onLeftList?.();
      }
      setConfirmation(null);
    } catch (error: unknown) {
      sharingToaster.create({ title: friendlyError(error), type: 'error' });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Box>
      <PageHeader
        description="Gerencie quem pode visualizar ou editar esta lista."
        eyebrow={listName}
        title="Pessoas com acesso"
      />

      {members.loading ? <LoadingState label="Carregando membros" rows={3} /> : null}
      {members.error !== null ? (
        <ErrorState onRetry={members.retry} title="Não foi possível carregar os membros" />
      ) : null}
      {!members.loading && members.error === null && members.value.length === 0 ? (
        <EmptyState
          compact
          description="Você não possui mais acesso a esta lista."
          icon={Users}
          title="Nenhum acesso encontrado"
        />
      ) : null}

      <Stack gap="0">
        {members.value.map((member) => {
          const name = memberDisplayName(member);
          const isOwner = member.role === 'owner';
          return (
            <Flex
              align={{ base: 'flex-start', sm: 'center' }}
              borderBottomColor="app.border"
              borderBottomWidth="1px"
              direction={{ base: 'column', sm: 'row' }}
              gap="3"
              justify="space-between"
              key={member.uid}
              py="4"
            >
              <HStack gap="3" minW="0">
                <MemberAvatar name={name} photoURL={member.photoURLSnapshot} size="md" />
                <Box minW="0">
                  <Text color="app.text" fontWeight="semibold" truncate>
                    {name}
                    {member.uid === actor.uid ? ' (você)' : ''}
                  </Text>
                  <Text color="app.muted" fontSize="sm">
                    {ROLE_LABELS[member.role]}
                  </Text>
                </Box>
              </HStack>

              {currentUserRole === 'owner' && !isOwner ? (
                <HStack width={{ base: 'full', sm: 'auto' }}>
                  <NativeSelect.Root
                    disabled={busyAction === `role:${member.uid}`}
                    flex="1"
                    size="sm"
                    width={{ sm: '11rem' }}
                  >
                    <NativeSelect.Field
                      aria-label={`Permissão de ${name}`}
                      onChange={(event) =>
                        void changeRole(member, event.currentTarget.value as InvitableListRole)
                      }
                      value={member.role}
                    >
                      <option value="editor">Pode editar</option>
                      <option value="viewer">Somente visualizar</option>
                    </NativeSelect.Field>
                    <NativeSelect.Indicator />
                  </NativeSelect.Root>
                  <Button
                    aria-label={`Remover ${name}`}
                    colorPalette="red"
                    onClick={() => setConfirmation({ kind: 'remove', member })}
                    size="sm"
                    variant="ghost"
                  >
                    <UserMinus aria-hidden="true" />
                  </Button>
                </HStack>
              ) : null}
            </Flex>
          );
        })}
      </Stack>

      {currentUserRole !== 'owner' && currentMember !== null ? (
        <Button
          colorPalette="red"
          mt="6"
          onClick={() => setConfirmation({ kind: 'leave', member: currentMember })}
          variant="outline"
        >
          Sair da lista
        </Button>
      ) : null}

      {currentUserRole === 'owner' ? (
        <Stack gap="8" mt="10">
          <Separator />
          <Stack gap="4">
            <Heading as="h2" color="app.text" fontSize="lg">
              Convidar por e-mail
            </Heading>
            <Text color="app.muted" fontSize="sm">
              O convite só aparece para uma conta autenticada com esse e-mail confirmado.
            </Text>
            <Flex align="flex-end" direction={{ base: 'column', md: 'row' }} gap="3">
              <Field.Root flex="1" invalid={emailError !== null} width="full">
                <Field.Label>E-mail</Field.Label>
                <Input
                  autoCapitalize="none"
                  autoComplete="email"
                  inputMode="email"
                  onChange={(event) => setEmail(event.currentTarget.value)}
                  placeholder="pessoa@exemplo.com"
                  value={email}
                />
                <Field.ErrorText>{emailError}</Field.ErrorText>
              </Field.Root>
              <NativeSelect.Root width={{ base: 'full', md: '12rem' }}>
                <NativeSelect.Field
                  aria-label="Permissão do convite por e-mail"
                  onChange={(event) => setEmailRole(event.currentTarget.value as InvitableListRole)}
                  value={emailRole}
                >
                  <option value="editor">Pode editar</option>
                  <option value="viewer">Somente visualizar</option>
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
              <Button
                colorPalette="teal"
                loading={busyAction === 'email'}
                loadingText="Enviando..."
                onClick={() => void sendEmailInvitation()}
                width={{ base: 'full', md: 'auto' }}
              >
                <Mail aria-hidden="true" />
                Enviar convite
              </Button>
            </Flex>
          </Stack>

          <Stack gap="4">
            <Heading as="h2" color="app.text" fontSize="lg">
              Convidar por link
            </Heading>
            <Text color="app.muted" fontSize="sm">
              O link expira em 7 dias, pode ser revogado e funciona uma única vez.
            </Text>
            <Flex direction={{ base: 'column', md: 'row' }} gap="3">
              <NativeSelect.Root width={{ base: 'full', md: '12rem' }}>
                <NativeSelect.Field
                  aria-label="Permissão do convite por link"
                  onChange={(event) => setLinkRole(event.currentTarget.value as InvitableListRole)}
                  value={linkRole}
                >
                  <option value="editor">Pode editar</option>
                  <option value="viewer">Somente visualizar</option>
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
              <Button
                loading={busyAction === 'link'}
                loadingText="Gerando..."
                onClick={() => void generateLink()}
                variant="outline"
              >
                <Link2 aria-hidden="true" />
                Gerar link seguro
              </Button>
            </Flex>
            {generatedLink !== null ? (
              <Stack
                bg="app.surface"
                borderColor="app.border"
                borderRadius="panel"
                borderWidth="1px"
                gap="3"
                p="4"
              >
                <Text fontSize="sm" fontWeight="semibold">
                  Copie agora: o token não poderá ser recuperado depois.
                </Text>
                <Flex direction={{ base: 'column', sm: 'row' }} gap="2">
                  <Input aria-label="Link de convite gerado" readOnly value={generatedLink} />
                  <Button onClick={() => void copyGeneratedLink()}>
                    <Share2 aria-hidden="true" />
                    Copiar
                  </Button>
                </Flex>
              </Stack>
            ) : null}
          </Stack>

          <Stack gap="3">
            <Heading as="h2" color="app.text" fontSize="lg">
              Convites pendentes
            </Heading>
            {outgoing.loading ? <LoadingState label="Carregando convites" rows={2} /> : null}
            {outgoing.error !== null ? (
              <ErrorState onRetry={outgoing.retry} title="Não foi possível carregar os convites" />
            ) : null}
            {!outgoing.loading && outgoing.error === null && outgoing.value.length === 0 ? (
              <Text color="app.muted" fontSize="sm">
                Nenhum convite pendente.
              </Text>
            ) : null}
            {outgoing.value.map((invitation) => (
              <Flex
                align="center"
                borderColor="app.border"
                borderRadius="control"
                borderWidth="1px"
                gap="3"
                justify="space-between"
                key={invitation.id}
                p="3"
              >
                <Box minW="0">
                  <Text fontWeight="medium" truncate>
                    {invitationLabel(invitation)}
                  </Text>
                  <HStack color="app.muted" fontSize="xs">
                    <Badge>{ROLE_LABELS[invitation.role]}</Badge>
                    <Text>
                      Expira em{' '}
                      {invitation.expiresAt ? formatDatePtBr(invitation.expiresAt) : '7 dias'}
                    </Text>
                  </HStack>
                </Box>
                <Button
                  colorPalette="red"
                  loading={busyAction === `revoke:${invitation.id}`}
                  onClick={() => void revoke(invitation)}
                  size="sm"
                  variant="ghost"
                >
                  Revogar
                </Button>
              </Flex>
            ))}
          </Stack>
        </Stack>
      ) : null}

      <ConfirmDialog
        confirmLabel={confirmation?.kind === 'leave' ? 'Sair da lista' : 'Remover acesso'}
        confirming={busyAction?.startsWith('confirm:') ?? false}
        description={
          confirmation?.kind === 'leave'
            ? 'Você perderá o acesso imediatamente. Para voltar, precisará de um novo convite.'
            : `Remover ${confirmation ? memberDisplayName(confirmation.member) : ''} desta lista? O acesso será revogado imediatamente.`
        }
        onCancel={() => setConfirmation(null)}
        onConfirm={() => void confirmMembershipMutation()}
        open={confirmation !== null}
        title={confirmation?.kind === 'leave' ? 'Sair desta lista?' : 'Remover membro?'}
      />
    </Box>
  );
}
