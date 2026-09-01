import {
  Badge,
  Box,
  Button,
  CloseButton,
  Dialog,
  Flex,
  HStack,
  Portal,
  Stack,
  Text,
} from '@chakra-ui/react';
import {
  Archive,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Pencil,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link as RouterLink, useNavigate, useParams } from 'react-router-dom';

import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from '@/shared/components';
import { formatCurrency, mapErrorToMessage } from '@/shared/utils';

import { changeListStatus, restoreList, softDeleteList } from '../application';
import { getListTypeDefinition, type ListSummary } from '../domain';
import { DuplicateListDialog } from './DuplicateListDialog';
import { useListFeature } from './ListFeatureContext';
import { ListForm } from './ListForm';
import { listToaster } from './listToaster';
import { useList } from './useListRepository';

export interface ListDetailsPageProps {
  /** Item UI is injected by the list-items feature without coupling repositories. */
  readonly children?: ReactNode | ((list: ListSummary) => ReactNode);
  /** Sharing UI is injected without coupling the lists feature to its repository. */
  readonly memberIndicator?: ReactNode | ((list: ListSummary) => ReactNode);
}

export function ListDetailsPage({ children, memberIndicator }: ListDetailsPageProps) {
  const { listId = '' } = useParams();
  const navigate = useNavigate();
  const { actorUid, repository } = useListFeature();
  const listState = useList(listId);
  const [editing, setEditing] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  if (listState.loading) return <LoadingState label="Carregando lista" rows={5} variant="detail" />;
  if (listState.error !== null) return <ErrorState onRetry={listState.retry} />;
  if (listState.value === null) {
    return (
      <EmptyState
        action={
          <Button asChild>
            <RouterLink to="/app/lists">Voltar às listas</RouterLink>
          </Button>
        }
        description="Ela pode ter sido removida ou seu acesso foi revogado."
        title="Lista não encontrada"
      />
    );
  }

  const list = listState.value;
  const content = typeof children === 'function' ? children(list) : children;
  const sharingSignal =
    typeof memberIndicator === 'function' ? memberIndicator(list) : memberIndicator;
  const definition = getListTypeDefinition(list.type);
  const isOwner = list.currentUserRole === 'owner';
  const hasActivePurchaseSession = list.activePurchaseSessionId != null;
  const duplicationInProgress = list.duplicationState === 'copying';

  const runAction = async (name: string, action: () => Promise<void>) => {
    setBusyAction(name);
    setActionError(null);
    try {
      await action();
    } catch (cause: unknown) {
      setActionError(mapErrorToMessage(cause));
    } finally {
      setBusyAction(null);
    }
  };

  const remove = async () => {
    await runAction('delete', async () => {
      await softDeleteList(repository, actorUid, list);
      listToaster.create({
        title: 'Lista removida.',
        description: 'Ela foi movida para a lixeira.',
        type: 'success',
        closable: true,
        action: {
          label: 'Desfazer',
          onClick: () => {
            void restoreList(repository, actorUid, list.id)
              .then(() => listToaster.create({ title: 'Lista restaurada.', type: 'success' }))
              .catch((cause: unknown) =>
                listToaster.create({ title: mapErrorToMessage(cause), type: 'error' }),
              );
          },
        },
      });
      void navigate('/app/lists', { replace: true });
    });
  };

  return (
    <Stack gap="6">
      <Button alignSelf="flex-start" asChild size="sm" variant="ghost">
        <RouterLink to="/app/lists">
          <ArrowLeft aria-hidden="true" /> Voltar
        </RouterLink>
      </Button>

      <PageHeader
        actions={
          <Flex gap="2" wrap="wrap" width={{ base: 'full', md: 'auto' }}>
            {duplicationInProgress ? (
              <Button disabled flex={{ base: '1', md: 'initial' }} variant="outline">
                <Users aria-hidden="true" /> Pessoas
              </Button>
            ) : (
              <Button asChild flex={{ base: '1', md: 'initial' }} variant="outline">
                <RouterLink to={`/app/lists/${list.id}/members`}>
                  <Users aria-hidden="true" /> Pessoas
                </RouterLink>
              </Button>
            )}
            <Button
              disabled={duplicationInProgress}
              flex={{ base: '1', md: 'initial' }}
              onClick={() => setDuplicating(true)}
              variant="outline"
            >
              <Copy aria-hidden="true" /> Duplicar
            </Button>
            {isOwner ? (
              <Button
                disabled={hasActivePurchaseSession || duplicationInProgress}
                flex={{ base: '1', md: 'initial' }}
                onClick={() => setEditing(true)}
                variant="outline"
              >
                <Pencil aria-hidden="true" /> Editar
              </Button>
            ) : null}
          </Flex>
        }
        description={list.description ?? definition.description}
        eyebrow={definition.label}
        title={list.name}
      />

      <Flex
        bg="app.surface"
        borderColor="app.border"
        borderRadius="panel"
        borderWidth="1px"
        direction={{ base: 'column', md: 'row' }}
        gap="4"
        justify="space-between"
        p={{ base: '4', md: '5' }}
      >
        <HStack gap="3" wrap="wrap">
          {sharingSignal}
          <Badge colorPalette={list.status === 'active' ? 'teal' : 'gray'} variant="subtle">
            {list.status === 'active'
              ? 'Ativa'
              : list.status === 'completed'
                ? 'Concluída'
                : 'Arquivada'}
          </Badge>
          {duplicationInProgress ? (
            <Badge colorPalette="orange" variant="subtle">
              Cópia em andamento
            </Badge>
          ) : null}
          {list.categoryNameSnapshot ? (
            <Text color="app.muted" fontSize="sm">
              {list.categoryNameSnapshot}
            </Text>
          ) : null}
          {list.budgetCents != null ? (
            <Text color="app.muted" fontSize="sm">
              Orçamento:{' '}
              <Text as="span" color="app.text" fontWeight="semibold">
                {formatCurrency(list.budgetCents)}
              </Text>
            </Text>
          ) : null}
        </HStack>

        {isOwner ? (
          <HStack gap="2" wrap="wrap">
            {list.status !== 'completed' ? (
              <Button
                disabled={hasActivePurchaseSession || duplicationInProgress}
                loading={busyAction === 'complete'}
                onClick={() =>
                  void runAction('complete', () =>
                    changeListStatus(repository, actorUid, list, 'completed'),
                  )
                }
                size="sm"
                variant="ghost"
              >
                <CheckCircle2 aria-hidden="true" /> Concluir
              </Button>
            ) : (
              <Button
                disabled={hasActivePurchaseSession || duplicationInProgress}
                loading={busyAction === 'reopen'}
                onClick={() =>
                  void runAction('reopen', () =>
                    changeListStatus(repository, actorUid, list, 'active'),
                  )
                }
                size="sm"
                variant="ghost"
              >
                <RotateCcw aria-hidden="true" /> Reabrir
              </Button>
            )}
            {list.status !== 'archived' ? (
              <Button
                disabled={hasActivePurchaseSession || duplicationInProgress}
                loading={busyAction === 'archive'}
                onClick={() =>
                  void runAction('archive', () =>
                    changeListStatus(repository, actorUid, list, 'archived'),
                  )
                }
                size="sm"
                variant="ghost"
              >
                <Archive aria-hidden="true" /> Arquivar
              </Button>
            ) : (
              <Button
                disabled={hasActivePurchaseSession || duplicationInProgress}
                loading={busyAction === 'unarchive'}
                onClick={() =>
                  void runAction('unarchive', () =>
                    changeListStatus(repository, actorUid, list, 'active'),
                  )
                }
                size="sm"
                variant="ghost"
              >
                <RotateCcw aria-hidden="true" /> Desarquivar
              </Button>
            )}
            <Button
              colorPalette="red"
              disabled={hasActivePurchaseSession}
              onClick={() => setConfirmingDelete(true)}
              size="sm"
              variant="ghost"
            >
              <Trash2 aria-hidden="true" /> Excluir
            </Button>
          </HStack>
        ) : (
          <Text color="app.muted" fontSize="sm">
            Acesso: {list.currentUserRole === 'editor' ? 'pode editar itens' : 'somente visualizar'}
          </Text>
        )}
      </Flex>

      {hasActivePurchaseSession && isOwner ? (
        <Text bg="app.accentSubtle" borderRadius="control" color="app.text" fontSize="sm" p="3">
          Há uma compra em andamento. Finalize ou cancele a sessão antes de editar, concluir,
          arquivar ou excluir esta lista.
        </Text>
      ) : null}

      {duplicationInProgress ? (
        <Stack bg="app.accentSubtle" borderRadius="control" gap="2" p="4">
          <Text fontWeight="semibold">Esta cópia ainda está sendo materializada.</Text>
          <Text color="app.muted" fontSize="sm">
            {list.duplicationItemsCopied ?? 0} de {list.duplicationExpectedItemCount ?? 0} itens
            foram confirmados. Repita a criação na lista de origem para retomar com segurança ou
            exclua esta cópia se não quiser continuar.
          </Text>
          {list.duplicationSourceListId !== undefined ? (
            <Button alignSelf="flex-start" asChild size="sm" variant="outline">
              <RouterLink to={`/app/lists/${list.duplicationSourceListId}`}>
                Voltar à lista de origem
              </RouterLink>
            </Button>
          ) : null}
        </Stack>
      ) : null}

      {actionError !== null ? (
        <Text color="app.danger" role="alert">
          {actionError}
        </Text>
      ) : null}

      {!duplicationInProgress &&
        (content ?? (
          <Box aria-label="Conteúdo da lista" minH="8rem">
            <EmptyState
              compact
              description="Adicione seu primeiro item para começar."
              title="Nenhum item aqui ainda"
            />
          </Box>
        ))}

      <Dialog.Root
        lazyMount
        onOpenChange={({ open }) => {
          if (!open) setEditing(false);
        }}
        open={editing}
        scrollBehavior="inside"
        size={{ base: 'full', md: 'xl' }}
        unmountOnExit
      >
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content
              bg="app.elevated"
              borderRadius={{ base: 'none', md: 'floating' }}
              maxH={{ base: '100dvh', md: '90dvh' }}
            >
              <Dialog.Header>
                <Dialog.Title>Editar lista</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                <ListForm
                  list={list}
                  onCancel={() => setEditing(false)}
                  onSaved={() => setEditing(false)}
                />
              </Dialog.Body>
              <Dialog.CloseTrigger asChild>
                <CloseButton aria-label="Fechar edição" size="sm" />
              </Dialog.CloseTrigger>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>

      <DuplicateListDialog
        list={list}
        onClose={() => setDuplicating(false)}
        onCreated={(createdId) => void navigate(`/app/lists/${createdId}`)}
        open={duplicating}
      />
      <ConfirmDialog
        confirming={busyAction === 'delete'}
        description={`A lista “${list.name}” irá para a lixeira e poderá ser restaurada por 7 dias.`}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={() => void remove()}
        open={confirmingDelete}
        title="Excluir esta lista?"
      />
    </Stack>
  );
}
