import { Badge, Button, Flex, Heading, HStack, Progress, Stack, Text } from '@chakra-ui/react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from '@/shared/components';
import { formatDatePtBr, mapErrorToMessage } from '@/shared/utils';

import { purgeList, restoreList, type PurgeProgress } from '../application';
import { getTrashDaysRemaining, type ListSummary } from '../domain';
import { useListFeature } from './ListFeatureContext';
import { listToaster } from './listToaster';
import { useTrash } from './useListRepository';

function progressLabel(progress: PurgeProgress | null): string {
  if (progress === null) return '';
  if (progress.completed) return 'Exclusão concluída';
  return `Removendo dados vinculados (${progress.deletedDocuments})…`;
}

export interface ListsTrashPageProps {
  readonly children?: ReactNode;
}

export function ListsTrashPage({ children }: ListsTrashPageProps) {
  const { actorUid, repository } = useListFeature();
  const trash = useTrash();
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<ListSummary | null>(null);
  const [purging, setPurging] = useState(false);
  const [purgeProgress, setPurgeProgress] = useState<PurgeProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const restore = async (list: ListSummary) => {
    setRestoringId(list.id);
    setError(null);
    try {
      await restoreList(repository, actorUid, list.id);
      listToaster.create({ title: 'Lista restaurada.', type: 'success' });
    } catch (cause: unknown) {
      setError(mapErrorToMessage(cause));
    } finally {
      setRestoringId(null);
    }
  };

  const permanentlyDelete = async () => {
    if (purgeTarget === null) return;
    setPurging(true);
    setPurgeProgress(null);
    setError(null);
    try {
      await purgeList(repository, actorUid, purgeTarget.id, setPurgeProgress);
      listToaster.create({ title: 'Lista excluída permanentemente.', type: 'success' });
      setPurgeTarget(null);
    } catch (cause: unknown) {
      setError(mapErrorToMessage(cause));
    } finally {
      setPurging(false);
    }
  };

  return (
    <Stack gap="6">
      <PageHeader
        description="Listas removidas podem ser restauradas durante o período de retenção."
        title="Lixeira"
      />

      {error !== null ? (
        <Text color="app.danger" role="alert">
          {error}
        </Text>
      ) : null}
      <Heading as="h2" fontSize="lg">
        Listas removidas
      </Heading>
      {trash.loading && trash.value.lists.length === 0 ? (
        <LoadingState label="Carregando lixeira" rows={4} />
      ) : trash.error !== null ? (
        <ErrorState onRetry={trash.retry} />
      ) : trash.value.lists.length === 0 ? (
        <EmptyState
          description="Quando você remover uma lista, ela aparecerá aqui antes da exclusão definitiva."
          title="Nenhuma lista removida"
        />
      ) : (
        <Stack gap="3">
          {trash.value.lists.map((list) => {
            const deletedAt = list.deletedAt;
            if (deletedAt == null) return null;
            const daysRemaining = getTrashDaysRemaining(deletedAt);
            return (
              <Flex
                align={{ base: 'stretch', md: 'center' }}
                bg="app.surface"
                borderColor="app.border"
                borderRadius="panel"
                borderWidth="1px"
                direction={{ base: 'column', md: 'row' }}
                gap="4"
                justify="space-between"
                key={list.id}
                p={{ base: '4', md: '5' }}
              >
                <Stack gap="1" minW="0">
                  <HStack wrap="wrap">
                    <Text fontWeight="semibold" lineClamp="1">
                      {list.name}
                    </Text>
                    <Badge colorPalette={daysRemaining <= 1 ? 'red' : 'gray'} variant="subtle">
                      {daysRemaining === 0
                        ? 'Retenção expirada'
                        : daysRemaining === 1
                          ? '1 dia restante'
                          : `${daysRemaining} dias restantes`}
                    </Badge>
                  </HStack>
                  <Text color="app.muted" fontSize="sm">
                    Removida em {formatDatePtBr(deletedAt)}
                  </Text>
                </Stack>
                <Flex direction={{ base: 'column', sm: 'row' }} gap="2">
                  <Button
                    loading={restoringId === list.id}
                    onClick={() => void restore(list)}
                    size="sm"
                    variant="outline"
                  >
                    <RotateCcw aria-hidden="true" /> Restaurar
                  </Button>
                  <Button
                    colorPalette="red"
                    onClick={() => setPurgeTarget(list)}
                    size="sm"
                    variant="outline"
                  >
                    <Trash2 aria-hidden="true" /> Excluir permanentemente
                  </Button>
                </Flex>
              </Flex>
            );
          })}
        </Stack>
      )}

      <ConfirmDialog
        confirming={purging}
        description={
          purgeTarget === null
            ? ''
            : `“${purgeTarget.name}” e todos os seus dados vinculados serão removidos. Esta ação não pode ser desfeita.`
        }
        onCancel={() => {
          if (!purging) {
            setPurgeTarget(null);
            setPurgeProgress(null);
          }
        }}
        onConfirm={() => void permanentlyDelete()}
        open={purgeTarget !== null}
        confirmLabel="Excluir permanentemente"
        title="Excluir sem possibilidade de restauração?"
      />

      {purging ? (
        <Stack
          aria-live="polite"
          bg="app.surface"
          borderColor="app.border"
          borderRadius="control"
          borderWidth="1px"
          bottom="6"
          gap="2"
          p="4"
          position="fixed"
          right={{ base: '4', md: '6' }}
          width={{ base: 'calc(100vw - 2rem)', sm: 'sm' }}
          zIndex="toast"
        >
          <Text fontSize="sm" fontWeight="medium">
            {progressLabel(purgeProgress) || 'Preparando exclusão…'}
          </Text>
          <Progress.Root colorPalette="red" size="xs" value={null}>
            <Progress.Track>
              <Progress.Range />
            </Progress.Track>
          </Progress.Root>
        </Stack>
      ) : null}

      {children}
    </Stack>
  );
}
