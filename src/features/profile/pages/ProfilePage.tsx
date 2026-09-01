import { zodResolver } from '@hookform/resolvers/zod';
import {
  Box,
  Button,
  CloseButton,
  Dialog,
  Field,
  Heading,
  Input,
  Link as ChakraLink,
  Portal,
  Stack,
  Text,
} from '@chakra-ui/react';
import {
  Cloud,
  Database,
  Info,
  KeyRound,
  LibraryBig,
  ListChecks,
  LogOut,
  MailCheck,
  Palette,
  Trash2,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link as RouterLink, useLocation } from 'react-router-dom';

import { ConfirmDialog, PageHeader } from '@/shared/components';
import { normalizeEmail } from '@/shared/utils';
import {
  AuthRouteLoading,
  FormError,
  FormSuccess,
  getAuthErrorMessage,
  passwordChangeSchema,
  profileSchema,
  type AuthUser,
  type PasswordChangeFormInput,
  type PasswordChangeFormValues,
  type ProfileFormInput,
  type ProfileFormValues,
  useAuth,
  userCanChangePassword,
} from '@/features/auth';
import { useOptionalSync } from '@/features/sync';

import type { AccountDeletionPort, AccountDeletionProgress } from '../services';

type FormFeedbackState = { kind: 'success' } | { kind: 'error'; message: string } | null;

function hasVerificationWarning(state: unknown): boolean {
  return (
    typeof state === 'object' &&
    state !== null &&
    'verificationEmailFailed' in state &&
    state.verificationEmailFailed === true
  );
}

function getLogoutErrorMessage(error: unknown, coordinatedCacheCleanup: boolean): string {
  if (coordinatedCacheCleanup && typeof error === 'object' && error !== null && 'code' in error) {
    const code = typeof error.code === 'string' ? error.code.replace(/^firestore\//, '') : '';
    if (code === 'failed-precondition') {
      return 'Feche as outras abas do Junto Lista e tente sair novamente para limpar os dados locais com segurança.';
    }
    if (code === 'unavailable' || code === 'deadline-exceeded') {
      return 'Não foi possível confirmar as alterações pendentes. Confira a conexão e tente novamente.';
    }
  }
  return getAuthErrorMessage(error);
}

function SettingsCard({
  children,
  description,
  icon: Icon,
  title,
}: {
  children: ReactNode;
  description: string;
  icon: typeof UserRound;
  title: string;
}) {
  return (
    <Box
      bg="app.surface"
      borderColor="app.border"
      borderRadius="panel"
      borderWidth="1px"
      p={{ base: '5', md: '6' }}
    >
      <Stack gap="5">
        <Stack gap="1">
          <Stack align="center" direction="row" gap="2">
            <Icon aria-hidden="true" color="currentColor" size={19} />
            <Heading as="h2" fontSize="lg">
              {title}
            </Heading>
          </Stack>
          <Text color="app.muted" fontSize="sm">
            {description}
          </Text>
        </Stack>
        {children}
      </Stack>
    </Box>
  );
}

function IdentityForm({ user }: { user: AuthUser }) {
  const auth = useAuth();
  const [feedback, setFeedback] = useState<FormFeedbackState>(null);
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<ProfileFormInput, unknown, ProfileFormValues>({
    defaultValues: { displayName: user.displayName ?? '' },
    resolver: zodResolver(profileSchema),
  });

  const onSubmit = handleSubmit(async ({ displayName }) => {
    setFeedback(null);
    try {
      await auth.updateDisplayName(displayName);
      setFeedback({ kind: 'success' });
    } catch (error: unknown) {
      setFeedback({ kind: 'error', message: getAuthErrorMessage(error) });
    }
  });

  return (
    <Stack asChild gap="4">
      <form
        noValidate
        onSubmit={(event) => {
          void onSubmit(event);
        }}
      >
        {feedback?.kind === 'success' ? <FormSuccess message="Perfil atualizado." /> : null}
        {feedback?.kind === 'error' ? <FormError message={feedback.message} /> : null}

        <Field.Root invalid={Boolean(errors.displayName)}>
          <Field.Label>Nome</Field.Label>
          <Input autoComplete="name" {...register('displayName')} />
          <Field.ErrorText>{errors.displayName?.message}</Field.ErrorText>
        </Field.Root>

        <Field.Root>
          <Field.Label>E-mail</Field.Label>
          <Input disabled readOnly value={user.email ?? 'Não informado'} />
          <Field.HelperText>O e-mail de entrada não pode ser alterado aqui.</Field.HelperText>
        </Field.Root>

        <Button
          alignSelf={{ base: 'stretch', sm: 'flex-start' }}
          colorPalette="teal"
          loading={isSubmitting}
          loadingText="Salvando..."
          type="submit"
        >
          Salvar perfil
        </Button>
      </form>
    </Stack>
  );
}

function EmailVerification({
  registrationWarning,
  user,
}: {
  registrationWarning: boolean;
  user: AuthUser;
}) {
  const auth = useAuth();
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<FormFeedbackState>(
    registrationWarning
      ? {
          kind: 'error',
          message: 'Não conseguimos enviar a confirmação durante o cadastro.',
        }
      : null,
  );

  if (user.email === null || user.emailVerified) {
    return null;
  }

  const handleSend = async () => {
    setSending(true);
    setFeedback(null);
    try {
      await auth.sendVerificationEmail();
      setFeedback({ kind: 'success' });
    } catch (error: unknown) {
      setFeedback({ kind: 'error', message: getAuthErrorMessage(error) });
    } finally {
      setSending(false);
    }
  };

  return (
    <SettingsCard
      description={`Confirme ${user.email} para manter sua conta recuperável.`}
      icon={MailCheck}
      title="Confirmar e-mail"
    >
      {feedback?.kind === 'success' ? (
        <FormSuccess message="E-mail de confirmação enviado. Verifique também a caixa de spam." />
      ) : null}
      {feedback?.kind === 'error' ? <FormError message={feedback.message} /> : null}
      <Button
        alignSelf={{ base: 'stretch', sm: 'flex-start' }}
        loading={sending}
        loadingText="Enviando..."
        onClick={() => void handleSend()}
        variant="outline"
      >
        Reenviar confirmação
      </Button>
    </SettingsCard>
  );
}

function PasswordForm({ user }: { user: AuthUser }) {
  const auth = useAuth();
  const [feedback, setFeedback] = useState<FormFeedbackState>(null);
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    reset,
  } = useForm<PasswordChangeFormInput, unknown, PasswordChangeFormValues>({
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      newPasswordConfirmation: '',
    },
    resolver: zodResolver(passwordChangeSchema),
  });

  if (!userCanChangePassword(user)) {
    return (
      <SettingsCard
        description="Sua conta usa um provedor externo para entrar."
        icon={KeyRound}
        title="Senha"
      >
        <Text color="app.muted" fontSize="sm">
          Gerencie sua senha diretamente no provedor utilizado pela conta.
        </Text>
      </SettingsCard>
    );
  }

  const onSubmit = handleSubmit(async (values) => {
    setFeedback(null);
    try {
      await auth.updatePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      reset();
      setFeedback({ kind: 'success' });
    } catch (error: unknown) {
      setFeedback({ kind: 'error', message: getAuthErrorMessage(error) });
    }
  });

  return (
    <SettingsCard
      description="Confirme a senha atual antes de escolher uma nova."
      icon={KeyRound}
      title="Alterar senha"
    >
      <Stack asChild gap="4">
        <form
          noValidate
          onSubmit={(event) => {
            void onSubmit(event);
          }}
        >
          {feedback?.kind === 'success' ? (
            <FormSuccess message="Senha alterada com segurança." />
          ) : null}
          {feedback?.kind === 'error' ? <FormError message={feedback.message} /> : null}

          <Field.Root invalid={Boolean(errors.currentPassword)}>
            <Field.Label>Senha atual</Field.Label>
            <Input
              autoComplete="current-password"
              type="password"
              {...register('currentPassword')}
            />
            <Field.ErrorText>{errors.currentPassword?.message}</Field.ErrorText>
          </Field.Root>

          <Field.Root invalid={Boolean(errors.newPassword)}>
            <Field.Label>Nova senha</Field.Label>
            <Input autoComplete="new-password" type="password" {...register('newPassword')} />
            <Field.ErrorText>{errors.newPassword?.message}</Field.ErrorText>
          </Field.Root>

          <Field.Root invalid={Boolean(errors.newPasswordConfirmation)}>
            <Field.Label>Confirmar nova senha</Field.Label>
            <Input
              autoComplete="new-password"
              type="password"
              {...register('newPasswordConfirmation')}
            />
            <Field.ErrorText>{errors.newPasswordConfirmation?.message}</Field.ErrorText>
          </Field.Root>

          <Button
            alignSelf={{ base: 'stretch', sm: 'flex-start' }}
            loading={isSubmitting}
            loadingText="Alterando..."
            type="submit"
            variant="outline"
          >
            Alterar senha
          </Button>
        </form>
      </Stack>
    </SettingsCard>
  );
}

function AccountDeletionSection({
  eligibilityPort,
  user,
}: {
  eligibilityPort?: AccountDeletionPort;
  user: AuthUser;
}) {
  const auth = useAuth();
  const sync = useOptionalSync();
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [eligible, setEligible] = useState(false);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [confirmationText, setConfirmationText] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deletionError, setDeletionError] = useState<string | null>(null);
  const [progress, setProgress] = useState<AccountDeletionProgress | null>(null);

  const closeConfirmation = () => {
    if (deleting) return;
    setConfirmationOpen(false);
    setConfirmationText('');
    setCurrentPassword('');
    setDeletionError(null);
    setProgress(null);
  };

  const checkEligibility = async () => {
    if (eligibilityPort === undefined) {
      return;
    }

    setChecking(true);
    setMessage(null);
    try {
      const result = await eligibilityPort.check(user.uid);
      if (result.eligible) {
        setEligible(true);
        setMessage('Nenhuma lista compartilhada ficaria órfã.');
        setConfirmationOpen(true);
        return;
      }

      setEligible(false);
      const ownedListCount = result.blockers.reduce((total, blocker) => total + blocker.count, 0);
      setMessage(
        `Você ainda é responsável por ${ownedListCount} ${ownedListCount === 1 ? 'lista compartilhada' : 'listas compartilhadas'}. Transfira ou remova o compartilhamento antes de excluir a conta.`,
      );
    } catch {
      setEligible(false);
      setMessage('Não foi possível verificar suas listas compartilhadas. Tente novamente.');
    } finally {
      setChecking(false);
    }
  };

  const deleteAccount = async () => {
    if (eligibilityPort === undefined || confirmationText !== 'EXCLUIR') return;
    if (sync === null) {
      setDeletionError(
        'A proteção dos dados locais não está disponível. Recarregue o aplicativo e tente novamente.',
      );
      return;
    }
    if (sync.state === 'offline') {
      setDeletionError(
        'Conecte este dispositivo à internet antes de excluir a conta. Nenhum dado foi removido.',
      );
      return;
    }

    setDeleting(true);
    setDeletionError(null);
    setProgress({ phase: 'checking', deletedDocuments: 0 });
    try {
      const expectedUid = await auth.reauthenticateForAccountDeletion({ currentPassword });
      const removeFirestoreData = () =>
        eligibilityPort.deleteData(
          {
            uid: expectedUid,
            verifiedEmailNormalized:
              user.emailVerified && user.email !== null ? normalizeEmail(user.email) : null,
          },
          setProgress,
        );

      const result = await sync.endSession({
        beforeTerminate: removeFirestoreData,
        discardPendingWrites: false,
        requireOnline: true,
        signOut: () => auth.deleteCurrentUser(expectedUid),
      });
      if (result === 'online-required') {
        setDeletionError(
          'Conecte este dispositivo à internet antes de excluir a conta. Nenhum dado foi removido.',
        );
        setDeleting(false);
      }
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String(error.code).replace(/^firestore\//, '')
          : '';
      if (code === 'owned-shared-lists') {
        setEligible(false);
        setDeletionError(
          'Uma lista passou a ter outros membros. Resolva a responsabilidade por ela e verifique novamente.',
        );
      } else if (code === 'failed-precondition') {
        setDeletionError(
          'Feche as outras abas do Junto Lista e tente novamente para remover os dados locais com segurança.',
        );
      } else if (code === 'unavailable' || code === 'deadline-exceeded') {
        setDeletionError('A conexão com o servidor falhou. Confira a internet e tente novamente.');
      } else {
        setDeletionError(getAuthErrorMessage(error));
      }
      setDeleting(false);
    }
  };

  const progressLabels: Record<AccountDeletionProgress['phase'], string> = {
    checking: 'Confirmando segurança da exclusão…',
    lists: 'Removendo listas particulares…',
    memberships: 'Saindo de listas compartilhadas…',
    invitations: 'Removendo convites…',
    personal_data: 'Removendo catálogo e preferências…',
    profile: 'Finalizando dados do perfil…',
  };

  const passwordRequired = userCanChangePassword(user);
  const canConfirm =
    confirmationText === 'EXCLUIR' && (!passwordRequired || currentPassword.length > 0);

  return (
    <>
      <SettingsCard
        description="Remove permanentemente a credencial, os dados pessoais e as listas que pertencem somente a você."
        icon={Trash2}
        title="Excluir conta"
      >
        {message ? (
          eligible ? (
            <FormSuccess message={message} />
          ) : (
            <FormError message={message} />
          )
        ) : null}
        {eligibilityPort === undefined ? (
          <Text color="app.muted" fontSize="sm">
            A exclusão segura ainda não está disponível. Nenhum dado será removido sem verificar as
            listas compartilhadas.
          </Text>
        ) : (
          <Button
            alignSelf={{ base: 'stretch', sm: 'flex-start' }}
            colorPalette="red"
            loading={checking}
            loadingText="Verificando..."
            onClick={() => void checkEligibility()}
            variant="outline"
          >
            {eligible ? 'Reabrir confirmação' : 'Verificar e excluir conta'}
          </Button>
        )}
      </SettingsCard>

      <Dialog.Root
        closeOnEscape={!deleting}
        closeOnInteractOutside={!deleting}
        lazyMount
        onOpenChange={({ open }) => {
          if (!open && confirmationOpen) closeConfirmation();
        }}
        open={confirmationOpen}
        role="alertdialog"
        unmountOnExit
      >
        <Portal>
          <Dialog.Backdrop backdropFilter="blur(2px)" />
          <Dialog.Positioner p="4">
            <Dialog.Content bg="app.elevated" borderRadius="floating" maxW="lg" shadow="floating">
              <Dialog.Header pr="12">
                <Dialog.Title>Excluir conta permanentemente?</Dialog.Title>
                <Dialog.Description color="app.muted">
                  Esta ação não pode ser desfeita.
                </Dialog.Description>
              </Dialog.Header>
              <Dialog.Body>
                <Stack gap="4">
                  <Text color="app.muted" fontSize="sm">
                    Listas particulares, catálogo pessoal, referências, convites e perfil serão
                    removidos. Registros históricos compartilhados permanecem como snapshots na
                    lista de seus respectivos responsáveis.
                  </Text>
                  {passwordRequired ? (
                    <Field.Root required>
                      <Field.Label>Senha atual para confirmar</Field.Label>
                      <Input
                        autoComplete="current-password"
                        disabled={deleting}
                        onChange={(event) => setCurrentPassword(event.currentTarget.value)}
                        type="password"
                        value={currentPassword}
                      />
                    </Field.Root>
                  ) : null}
                  <Field.Root required>
                    <Field.Label>Digite EXCLUIR para confirmar</Field.Label>
                    <Input
                      autoCapitalize="characters"
                      autoComplete="off"
                      disabled={deleting}
                      onChange={(event) => setConfirmationText(event.currentTarget.value)}
                      value={confirmationText}
                    />
                  </Field.Root>
                  {progress !== null && deleting ? (
                    <Text aria-live="polite" color="app.muted" fontSize="sm">
                      {progressLabels[progress.phase]} {progress.deletedDocuments} documentos
                      processados.
                    </Text>
                  ) : null}
                  {deletionError !== null ? <FormError message={deletionError} /> : null}
                </Stack>
              </Dialog.Body>
              <Dialog.Footer gap="3">
                <Button disabled={deleting} onClick={closeConfirmation} variant="outline">
                  Cancelar
                </Button>
                <Button
                  colorPalette="red"
                  disabled={!canConfirm}
                  loading={deleting}
                  loadingText="Excluindo..."
                  onClick={() => void deleteAccount()}
                >
                  Excluir minha conta
                </Button>
              </Dialog.Footer>
              {!deleting ? (
                <Dialog.CloseTrigger asChild>
                  <CloseButton aria-label="Fechar exclusão de conta" size="sm" />
                </Dialog.CloseTrigger>
              ) : null}
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </>
  );
}

export interface ProfilePageProps {
  accountDeletionEligibility?: AccountDeletionPort;
}

export function ProfilePage({ accountDeletionEligibility }: ProfilePageProps) {
  const auth = useAuth();
  const sync = useOptionalSync();
  const location = useLocation();
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [discardConfirmationOpen, setDiscardConfirmationOpen] = useState(false);

  if (auth.user === null) {
    return <AuthRouteLoading />;
  }

  const handleLogout = async (discardPendingWrites = false) => {
    setLogoutLoading(true);
    setLogoutError(null);
    try {
      if (sync === null) {
        await auth.logout();
        return;
      }

      const result = await sync.endSession({
        discardPendingWrites,
        signOut: () => auth.logout(),
      });
      if (result === 'discard-confirmation-required') {
        setDiscardConfirmationOpen(true);
        setLogoutLoading(false);
      }
    } catch (error: unknown) {
      setLogoutError(getLogoutErrorMessage(error, sync !== null));
      setLogoutLoading(false);
    }
  };

  return (
    <>
      <PageHeader
        description="Gerencie seus dados de conta, segurança e preferências."
        eyebrow="Configurações"
        title="Perfil"
      />

      <Stack gap="5" maxW="3xl">
        <SettingsCard
          description="Esses dados identificam você em listas compartilhadas."
          icon={UserRound}
          title="Dados pessoais"
        >
          <IdentityForm user={auth.user} />
        </SettingsCard>

        <EmailVerification
          registrationWarning={hasVerificationWarning(location.state)}
          user={auth.user}
        />

        <PasswordForm user={auth.user} />

        <SettingsCard
          description="Escolha como o aplicativo aparece neste dispositivo."
          icon={Palette}
          title="Aparência"
        >
          <ChakraLink asChild color="app.accent" fontWeight="semibold">
            <RouterLink to="/app/settings/appearance">Configurar tema</RouterLink>
          </ChakraLink>
        </SettingsCard>

        <SettingsCard
          description="Defina comportamentos padrão e organize as categorias das suas listas."
          icon={ListChecks}
          title="Listas"
        >
          <Stack align="flex-start" gap="2">
            <ChakraLink asChild color="app.accent" fontWeight="semibold">
              <RouterLink to="/app/settings/lists">Configurar preferências de listas</RouterLink>
            </ChakraLink>
            <ChakraLink asChild color="app.accent" fontWeight="semibold">
              <RouterLink to="/app/settings/list-categories">
                Organizar categorias de listas
              </RouterLink>
            </ChakraLink>
          </Stack>
        </SettingsCard>

        <SettingsCard
          description="Aceite convites enviados ao seu e-mail confirmado."
          icon={UserPlus}
          title="Compartilhamento"
        >
          <ChakraLink asChild color="app.accent" fontWeight="semibold">
            <RouterLink to="/app/invitations">Ver convites pendentes</RouterLink>
          </ChakraLink>
        </SettingsCard>

        <SettingsCard
          description="Gerencie itens pessoais, categorias, unidades e tags usadas nas listas."
          icon={LibraryBig}
          title="Catálogo"
        >
          <ChakraLink asChild color="app.accent" fontWeight="semibold">
            <RouterLink to="/app/settings/catalog">Configurar catálogo e referências</RouterLink>
          </ChakraLink>
        </SettingsCard>

        <SettingsCard
          description="Consulte conexão, cache e alterações que ainda aguardam confirmação."
          icon={Cloud}
          title="Sincronização"
        >
          <ChakraLink asChild color="app.accent" fontWeight="semibold">
            <RouterLink to="/app/settings/sync">Ver estado de sincronização</RouterLink>
          </ChakraLink>
        </SettingsCard>

        <SettingsCard
          description="Sua sessão será encerrada somente neste dispositivo."
          icon={LogOut}
          title="Sessão"
        >
          {logoutError ? <FormError message={logoutError} /> : null}
          <Button
            alignSelf={{ base: 'stretch', sm: 'flex-start' }}
            colorPalette="red"
            loading={logoutLoading}
            loadingText="Saindo..."
            onClick={() => void handleLogout()}
            variant="outline"
          >
            <LogOut aria-hidden="true" />
            Sair
          </Button>
        </SettingsCard>

        <SettingsCard
          description="Acesse a lixeira e controle exclusões permanentes."
          icon={Database}
          title="Dados"
        >
          <ChakraLink asChild color="app.accent" fontWeight="semibold">
            <RouterLink to="/app/settings/data">Gerenciar dados</RouterLink>
          </ChakraLink>
        </SettingsCard>

        <SettingsCard
          description="Consulte versão e ambiente desta instalação."
          icon={Info}
          title="Sobre"
        >
          <ChakraLink asChild color="app.accent" fontWeight="semibold">
            <RouterLink to="/app/settings/about">Ver informações do aplicativo</RouterLink>
          </ChakraLink>
        </SettingsCard>

        <AccountDeletionSection eligibilityPort={accountDeletionEligibility} user={auth.user} />
      </Stack>

      <ConfirmDialog
        cancelLabel="Continuar no aplicativo"
        confirmLabel="Descartar e sair"
        confirming={logoutLoading}
        description="Há alterações deste dispositivo aguardando conexão. Se sair agora, elas serão descartadas do cache e não chegarão ao servidor."
        onCancel={() => setDiscardConfirmationOpen(false)}
        onConfirm={() => {
          setDiscardConfirmationOpen(false);
          void handleLogout(true);
        }}
        open={discardConfirmationOpen}
        title="Descartar alterações não sincronizadas?"
        tone="danger"
      />
    </>
  );
}
