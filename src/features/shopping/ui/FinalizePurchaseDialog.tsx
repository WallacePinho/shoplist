import {
  Button,
  CloseButton,
  Dialog,
  Field,
  Input,
  NativeSelect,
  Portal,
  Progress,
  SimpleGrid,
  Stack,
  Text,
} from '@chakra-ui/react';
import { useState } from 'react';

import type { PendingItemsResolution, PurchaseSession } from '@/shared/types';
import { formatCurrency, formatDatePtBr } from '@/shared/utils';
import { useOptionalSync } from '@/features/sync';

import { finalizePurchaseSession, type PurchaseFinalizationProgress } from '../application';
import type { PurchaseBudgetSummary, ShoppingListHost } from '../domain';
import { useShoppingFeature } from './ShoppingFeatureContext';
import { mapShoppingErrorToMessage } from './shoppingErrorMessage';

export interface FinalizePurchaseDialogProps {
  readonly list: ShoppingListHost;
  readonly session: PurchaseSession;
  readonly summary: PurchaseBudgetSummary;
  readonly hasPendingWrites: boolean;
  readonly offline: boolean;
  readonly onClose: () => void;
  readonly onCompleted: (pendingListId: string | null) => void;
}

function progressLabel(progress: PurchaseFinalizationProgress): string {
  const labels = {
    freezing: 'Congelando a sessão',
    materializing_history: 'Criando registros de preço',
    copying_pending_items: 'Copiando itens pendentes',
    ready: 'Conferindo resumo',
    committing: 'Concluindo compra',
  } as const;
  return labels[progress.phase];
}

export function FinalizePurchaseDialog({
  hasPendingWrites,
  list,
  onClose,
  onCompleted,
  offline,
  session,
  summary,
}: FinalizePurchaseDialogProps) {
  const { actorDisplayName, actorUid, repository } = useShoppingFeature();
  const sync = useOptionalSync();
  const persistedResolution = session.pendingItemsResolution ?? null;
  const [resolution, setResolution] = useState<PendingItemsResolution>(
    persistedResolution ?? 'keep_in_list',
  );
  const [pendingListName, setPendingListName] = useState(
    session.pendingListNameSnapshot ?? `${list.name} — pendentes`,
  );
  const [progress, setProgress] = useState<PurchaseFinalizationProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const submitting = progress !== null;

  const submit = async () => {
    setError(null);
    setProgress({ phase: 'freezing', processedDocuments: 0, totalDocuments: 1 });
    try {
      const result = await finalizePurchaseSession(
        repository,
        {
          actorUid,
          actorDisplayName,
          listId: list.id,
          listName: list.name,
          sessionId: session.id,
          role: list.currentUserRole,
          resolution: persistedResolution ?? resolution,
          pendingListName:
            (persistedResolution ?? resolution) === 'create_new_list'
              ? (session.pendingListNameSnapshot ?? pendingListName)
              : undefined,
          hasPendingWrites,
        },
        setProgress,
      );
      onCompleted(result.pendingListId);
    } catch (reason: unknown) {
      sync?.reportError(reason);
      setProgress(null);
      setError(mapShoppingErrorToMessage(reason));
    }
  };

  return (
    <Dialog.Root
      closeOnEscape={!submitting}
      closeOnInteractOutside={!submitting}
      onOpenChange={({ open }) => {
        if (!open && !submitting) onClose();
      }}
      open
      role="alertdialog"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner p="4">
          <Dialog.Content bg="app.elevated" borderRadius="floating" maxW="lg">
            <Dialog.Header>
              <Dialog.Title>
                {persistedResolution ? 'Retomar finalização' : 'Finalizar compra'}
              </Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <Stack gap="5">
                <SimpleGrid columns={{ base: 1, sm: 2 }} gap="3">
                  <Stack gap="0">
                    <Text color="app.muted" fontSize="xs">
                      Estabelecimento
                    </Text>
                    <Text fontWeight="semibold">
                      {session.defaultStoreNameSnapshot ?? 'Sem estabelecimento'}
                    </Text>
                  </Stack>
                  <Stack gap="0">
                    <Text color="app.muted" fontSize="xs">
                      Sessão iniciada
                    </Text>
                    <Text fontWeight="semibold">{formatDatePtBr(session.startedAt)}</Text>
                  </Stack>
                </SimpleGrid>
                <SimpleGrid columns={3} gap="3">
                  <Stack gap="0">
                    <Text color="app.muted" fontSize="xs">
                      Itens comprados
                    </Text>
                    <Text fontWeight="bold">{summary.purchasedItemCount}</Text>
                  </Stack>
                  <Stack gap="0">
                    <Text color="app.muted" fontSize="xs">
                      Estimativa
                    </Text>
                    <Text fontWeight="bold">
                      ~ {formatCurrency(summary.purchasedEstimatedTotalCents)}
                    </Text>
                  </Stack>
                  <Stack gap="0">
                    <Text color="app.muted" fontSize="xs">
                      Pago
                    </Text>
                    <Text fontWeight="bold">{formatCurrency(summary.paidTotalCents)}</Text>
                  </Stack>
                </SimpleGrid>
                <Text color={summary.differenceCents > 0 ? 'orange.fg' : 'app.muted'} fontSize="sm">
                  Diferença: {summary.differenceCents > 0 ? '+' : ''}
                  {formatCurrency(summary.differenceCents)}
                </Text>

                {summary.pendingItemCount > 0 ? (
                  <Field.Root>
                    <Field.Label>
                      Existem {summary.pendingItemCount} itens não comprados. O que deseja fazer?
                    </Field.Label>
                    <NativeSelect.Root disabled={persistedResolution !== null || submitting}>
                      <NativeSelect.Field
                        onChange={(event) =>
                          setResolution(event.target.value as PendingItemsResolution)
                        }
                        value={persistedResolution ?? resolution}
                      >
                        <option value="keep_in_list">Manter na lista</option>
                        <option value="complete_list">Concluir lista mesmo assim</option>
                        <option value="create_new_list">Criar nova lista com pendentes</option>
                      </NativeSelect.Field>
                      <NativeSelect.Indicator />
                    </NativeSelect.Root>
                  </Field.Root>
                ) : null}

                {(persistedResolution ?? resolution) === 'create_new_list' ? (
                  <Field.Root required>
                    <Field.Label>Nome da nova lista</Field.Label>
                    <Input
                      disabled={persistedResolution !== null || submitting}
                      maxLength={120}
                      onChange={(event) => setPendingListName(event.target.value)}
                      value={session.pendingListNameSnapshot ?? pendingListName}
                    />
                  </Field.Root>
                ) : null}

                {hasPendingWrites ? (
                  <Text color="orange.fg" role="status">
                    Sincronizando alterações. Aguarde antes de finalizar.
                  </Text>
                ) : null}
                {offline ? (
                  <Text color="orange.fg" role="status">
                    Você está offline. Reconecte-se para concluir definitivamente.
                  </Text>
                ) : null}
                {progress ? (
                  <Stack gap="2" role="status">
                    <Text fontSize="sm">{progressLabel(progress)}</Text>
                    <Progress.Root
                      max={progress.totalDocuments ?? 1}
                      size="sm"
                      value={progress.processedDocuments}
                    >
                      <Progress.Track>
                        <Progress.Range />
                      </Progress.Track>
                    </Progress.Root>
                    <Text color="app.muted" fontSize="xs">
                      Não feche o aplicativo. Se a conexão cair, esta etapa poderá ser retomada.
                    </Text>
                  </Stack>
                ) : null}
                {error ? (
                  <Text color="red.fg" role="alert">
                    {error}
                  </Text>
                ) : null}
              </Stack>
            </Dialog.Body>
            <Dialog.Footer gap="3">
              <Button disabled={submitting} onClick={onClose} variant="outline">
                Voltar
              </Button>
              <Button
                disabled={
                  hasPendingWrites ||
                  offline ||
                  ((persistedResolution ?? resolution) === 'create_new_list' &&
                    (session.pendingListNameSnapshot ?? pendingListName).trim().length === 0)
                }
                loading={submitting}
                loadingText="Finalizando..."
                onClick={() => void submit()}
              >
                Confirmar finalização
              </Button>
            </Dialog.Footer>
            {!submitting ? (
              <Dialog.CloseTrigger asChild>
                <CloseButton aria-label="Fechar" size="sm" />
              </Dialog.CloseTrigger>
            ) : null}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
