import {
  Badge,
  Box,
  Button,
  Collapsible,
  Flex,
  HStack,
  Separator,
  Stack,
  Text,
} from '@chakra-ui/react';
import { ChevronDown, CircleStop, ListPlus, Play, ShoppingCart, WifiOff } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import { ConfirmDialog, EmptyState, ErrorState, LoadingState } from '@/shared/components';
import { useOptionalSync, useSyncSource } from '@/features/sync';
import { formatCurrency } from '@/shared/utils';

import { cancelPurchaseSession } from '../application';
import {
  calculatePurchaseBudgetSummary,
  mergeShoppingItems,
  type ShoppingListHost,
} from '../domain';
import { FinalizePurchaseDialog } from './FinalizePurchaseDialog';
import { PurchaseBudgetCard } from './PurchaseBudgetCard';
import { ShoppingPurchaseItemRow } from './ShoppingPurchaseItemRow';
import { StartPurchaseSessionDialog } from './StartPurchaseSessionDialog';
import { useShoppingFeature } from './ShoppingFeatureContext';
import { mapShoppingErrorToMessage } from './shoppingErrorMessage';
import { shoppingToaster } from './shoppingToaster';
import {
  useActivePurchaseSession,
  usePurchaseSessionRecords,
  useShoppingItems,
  useStores,
} from './useShoppingData';

export interface ShoppingPanelProps {
  readonly list: ShoppingListHost;
  /** Planning/item management stays injected to avoid coupling Shopping to Items. */
  readonly children?: ReactNode;
}

export function ShoppingPanel({ children, list }: ShoppingPanelProps) {
  const { actorUid, repository } = useShoppingFeature();
  const stores = useStores();
  const items = useShoppingItems(list.id);
  const activeSession = useActivePurchaseSession(list.id);
  const session = activeSession.value.session;
  const records = usePurchaseSessionRecords(list.id, session?.id ?? null);
  const [startOpen, setStartOpen] = useState(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const sync = useOptionalSync();
  const views = useMemo(
    () => mergeShoppingItems(items.value.items, records.value.records, session?.startedAt ?? null),
    [items.value.items, records.value.records, session?.startedAt],
  );
  const summary = useMemo(
    () => calculatePurchaseBudgetSummary(views, list.budgetCents),
    [list.budgetCents, views],
  );
  const pendingWrites =
    items.value.hasPendingWrites ||
    activeSession.value.hasPendingWrites ||
    records.value.hasPendingWrites;
  const fromCache =
    items.value.fromCache || activeSession.value.fromCache || records.value.fromCache;
  const canManage = list.currentUserRole === 'owner';
  const canParticipate = list.currentUserRole !== 'viewer';
  const finalizing = session !== null && session.finalizationState !== 'none';
  const offline = sync?.state === 'offline';

  useSyncSource(`shopping:${list.id}:items`, items.value, !items.loading);
  useSyncSource(`shopping:${list.id}:session`, activeSession.value, !activeSession.loading);
  useSyncSource(`shopping:${list.id}:records`, records.value, session !== null && !records.loading);
  useSyncSource(`shopping:${list.id}:stores:${actorUid}`, stores.value, !stores.loading);

  const grouped = useMemo(() => {
    const groups = new Map<string, typeof views>();
    views.forEach((view) => {
      const label = view.item.categoryNameSnapshot ?? 'Outros';
      groups.set(label, [...(groups.get(label) ?? []), view]);
    });
    return [...groups.entries()].sort(([left], [right]) => left.localeCompare(right, 'pt-BR'));
  }, [views]);

  const cancel = async () => {
    if (session === null) return;
    setCancelling(true);
    try {
      await cancelPurchaseSession(repository, {
        actorUid,
        listId: list.id,
        sessionId: session.id,
        role: list.currentUserRole,
      });
      setCancelOpen(false);
      shoppingToaster.create({ title: 'Sessão de compra cancelada.', type: 'success' });
    } catch (error: unknown) {
      sync?.reportError(error);
      shoppingToaster.create({
        title: 'Não foi possível cancelar.',
        description: mapShoppingErrorToMessage(error),
        type: 'error',
      });
    } finally {
      setCancelling(false);
    }
  };

  if (
    (items.loading && items.value.items.length === 0) ||
    (activeSession.loading && activeSession.value.session === null)
  ) {
    return <LoadingState label="Carregando compra" rows={6} />;
  }
  const loadError = items.error ?? activeSession.error ?? stores.error ?? records.error;
  if (loadError !== null) {
    return (
      <ErrorState
        description="Não foi possível carregar a sessão de compra."
        onRetry={() => {
          items.retry();
          activeSession.retry();
          stores.retry();
          records.retry();
        }}
      />
    );
  }

  if (list.type !== 'shopping') return null;

  return (
    <Stack gap="5">
      <Flex
        align={{ base: 'stretch', md: 'center' }}
        direction={{ base: 'column', md: 'row' }}
        gap="3"
        justify="space-between"
      >
        <Stack gap="1">
          <HStack>
            <ShoppingCart aria-hidden="true" size={20} />
            <Text fontSize="xl" fontWeight="bold">
              {session ? 'Compra em andamento' : 'Compra'}
            </Text>
            {pendingWrites ? <Badge colorPalette="orange">Sincronizando...</Badge> : null}
            {fromCache ? <Badge variant="outline">Dados em cache</Badge> : null}
            {sync ? <Badge colorPalette={offline ? 'orange' : 'teal'}>{sync.label}</Badge> : null}
          </HStack>
          {session ? (
            <Text color="app.muted" fontSize="sm">
              {session.defaultStoreNameSnapshot ?? 'Sem estabelecimento padrão'}
            </Text>
          ) : (
            <Text color="app.muted" fontSize="sm">
              Acompanhe orçamento, preços e o que ainda falta comprar.
            </Text>
          )}
        </Stack>
        {session === null && canManage && list.status === 'active' ? (
          <Button disabled={offline} onClick={() => setStartOpen(true)}>
            <Play /> Iniciar compra
          </Button>
        ) : null}
      </Flex>

      <PurchaseBudgetCard active={session !== null} summary={summary} />

      {session === null ? (
        <EmptyState
          action={
            canManage && list.status === 'active' ? (
              <Button disabled={offline} onClick={() => setStartOpen(true)}>
                Iniciar compra
              </Button>
            ) : undefined
          }
          description={
            canManage
              ? 'Escolha um estabelecimento padrão para começar.'
              : 'O proprietário pode iniciar uma sessão quando todos estiverem prontos.'
          }
          icon={ShoppingCart}
          title="Nenhuma compra em andamento"
        />
      ) : views.length === 0 ? (
        <EmptyState
          description="Adicione itens à lista antes ou durante a compra."
          title="Nenhum item para comprar"
        />
      ) : (
        <Stack gap="4">
          {finalizing ? (
            <Box bg="orange.subtle" borderRadius="panel" p="4">
              <HStack align="start">
                <WifiOff aria-hidden="true" size={18} />
                <Stack gap="1">
                  <Text fontWeight="semibold">Finalização pausada com segurança</Text>
                  <Text fontSize="sm">
                    O marcador {session.finalizationCommitId} preserva o progresso. Somente o
                    proprietário pode retomar.
                  </Text>
                </Stack>
              </HStack>
            </Box>
          ) : null}
          <Stack
            bg="app.surface"
            borderColor="app.border"
            borderRadius="panel"
            borderWidth="1px"
            gap="0"
            overflow="hidden"
          >
            {grouped.map(([category, categoryItems], index) => (
              <Box key={category}>
                {index > 0 ? <Separator /> : null}
                <Text
                  bg="app.subtle"
                  color="app.muted"
                  fontSize="xs"
                  fontWeight="bold"
                  letterSpacing="wide"
                  px="4"
                  py="2"
                  textTransform="uppercase"
                >
                  {category}
                </Text>
                {categoryItems.map((view) => (
                  <ShoppingPurchaseItemRow
                    editable={canParticipate && !finalizing}
                    key={view.item.id}
                    list={list}
                    session={session}
                    stores={stores.value.stores}
                    view={view}
                  />
                ))}
              </Box>
            ))}
          </Stack>

          <Flex
            align="center"
            bg="app.elevated"
            borderColor="app.border"
            borderRadius="panel"
            borderWidth="1px"
            bottom={{ base: '5rem', md: '1rem' }}
            direction={{ base: 'column', sm: 'row' }}
            gap="3"
            justify="space-between"
            p="4"
            position="sticky"
            shadow="md"
            zIndex="docked"
          >
            <Stack gap="0">
              <Text fontWeight="bold">{summary.pendingItemCount} restantes</Text>
              <Text color="app.muted" fontSize="sm">
                Pago {formatCurrency(summary.paidTotalCents)} · projeção{' '}
                {formatCurrency(summary.projectedTotalCents)}
              </Text>
            </Stack>
            {canManage ? (
              <HStack>
                {!finalizing ? (
                  <Button colorPalette="red" onClick={() => setCancelOpen(true)} variant="ghost">
                    <CircleStop /> Cancelar sessão
                  </Button>
                ) : null}
                <Button disabled={pendingWrites || offline} onClick={() => setFinalizeOpen(true)}>
                  {finalizing ? 'Retomar finalização' : 'Finalizar compra'}
                </Button>
              </HStack>
            ) : null}
          </Flex>
        </Stack>
      )}

      {children ? (
        session === null ? (
          children
        ) : (
          <Collapsible.Root lazyMount unmountOnExit>
            <Collapsible.Trigger asChild>
              <Button alignSelf="flex-start" variant="outline">
                <ListPlus aria-hidden="true" /> Adicionar ou gerenciar itens
                <Collapsible.Indicator>
                  <ChevronDown aria-hidden="true" />
                </Collapsible.Indicator>
              </Button>
            </Collapsible.Trigger>
            <Collapsible.Content pt="4">{children}</Collapsible.Content>
          </Collapsible.Root>
        )
      ) : null}

      {startOpen ? (
        <StartPurchaseSessionDialog
          list={list}
          onClose={() => setStartOpen(false)}
          onStarted={() => {
            setStartOpen(false);
            shoppingToaster.create({ title: 'Compra iniciada.', type: 'success' });
          }}
          stores={stores.value.stores}
        />
      ) : null}

      {finalizeOpen && session ? (
        <FinalizePurchaseDialog
          hasPendingWrites={pendingWrites}
          list={list}
          onClose={() => setFinalizeOpen(false)}
          onCompleted={(pendingListId) => {
            setFinalizeOpen(false);
            shoppingToaster.create({
              title: 'Compra finalizada.',
              description:
                pendingListId === null
                  ? 'O resumo já está disponível no histórico.'
                  : 'Uma nova lista foi criada com os itens pendentes.',
              type: 'success',
            });
          }}
          offline={offline}
          session={session}
          summary={summary}
        />
      ) : null}

      <ConfirmDialog
        confirming={cancelling}
        description="A sessão será encerrada. Alterações feitas nos itens continuarão na lista."
        onCancel={() => setCancelOpen(false)}
        onConfirm={() => void cancel()}
        open={cancelOpen}
        title="Cancelar sessão de compra?"
      />
    </Stack>
  );
}
