import {
  Badge,
  Box,
  Button,
  Collapsible,
  Flex,
  HStack,
  Progress,
  Stack,
  Text,
} from '@chakra-ui/react';
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { EmptyState, ErrorState, LoadingState, ConfirmDialog } from '@/shared/components';
import type { ListItem, SortMode } from '@/shared/types';
import { formatCurrency } from '@/shared/utils';
import { getListTypeCapabilities } from '@/features/lists/domain';
import { hasListPermission } from '@/features/sharing/domain';
import { useOptionalSync, useSyncSource } from '@/features/sync';

import {
  purgeListItem,
  reorderListItems,
  restoreListItem,
  setListItemCompleted,
  softDeleteListItem,
} from '../application';
import {
  DEFAULT_ITEM_FILTERS,
  filterAndSortItems,
  groupListItems,
  moveItemByDirection,
  sumItemPrices,
  visibleItemsForCompletedBehavior,
  type ItemFilters,
  type ItemGroupMode,
  type ListItemsHost,
} from '../domain';
import { AccessibleSortableItems } from './AccessibleSortableItems';
import { ItemDetailsDrawer } from './ItemDetailsDrawer';
import { ItemFilterBar } from './ItemFilterBar';
import { ItemReferenceManager } from './ItemReferenceManager';
import { useItemFeature } from './ItemFeatureContext';
import { mapItemErrorToMessage } from './itemErrorMessage';
import { itemToaster } from './itemToaster';
import { ListItemRow } from './ListItemRow';
import { QuickAddItem } from './QuickAddItem';
import { useItemReferenceData, useListItems } from './useItemData';

export interface ListItemsPanelProps {
  readonly list: ListItemsHost;
}

function filterIsDefault(filters: ItemFilters): boolean {
  return JSON.stringify(filters) === JSON.stringify(DEFAULT_ITEM_FILTERS);
}

export function ListItemsPanel({ list }: ListItemsPanelProps) {
  const { actorUid, listRepository, repository } = useItemFeature();
  const sync = useOptionalSync();
  const collection = useListItems(list.id);
  const references = useItemReferenceData();
  useSyncSource(`items:${list.id}:collection`, collection.value, !collection.loading);
  useSyncSource(`items:${list.id}:references`, references.value, !references.loading);
  const capabilities = getListTypeCapabilities(list.type);
  const completedBehavior =
    list.completedItemsBehavior ?? capabilities.defaultCompletedItemsBehavior;
  const [filters, setFilters] = useState<ItemFilters>(DEFAULT_ITEM_FILTERS);
  const [sortMode, setSortMode] = useState<SortMode>(list.sortMode);
  const [groupMode, setGroupMode] = useState<ItemGroupMode>('auto');
  const [completedExpanded, setCompletedExpanded] = useState(false);
  const [removedExpanded, setRemovedExpanded] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [purgeCandidateId, setPurgeCandidateId] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [sortSaving, setSortSaving] = useState(false);
  const activeItems = collection.value.items.filter((item) => item.deletedAt == null);
  const deletedItems = collection.value.items.filter((item) => item.deletedAt != null);
  const editable = hasListPermission(list.currentUserRole, 'item:update');
  const canCreate = hasListPermission(list.currentUserRole, 'item:create');
  const filtered = filterAndSortItems(activeItems, filters, sortMode, completedBehavior);
  const collapsedCompletedCount = filtered.filter((item) => item.completed).length;
  const visible = visibleItemsForCompletedBehavior(filtered, completedBehavior, completedExpanded);
  const automaticGroup =
    sortMode === 'manual'
      ? 'none'
      : sortMode === 'category'
        ? 'category'
        : capabilities.primaryGrouping;
  const groups = groupListItems(visible, groupMode, automaticGroup);
  const prices = sumItemPrices(activeItems);
  const completedCount = activeItems.filter((item) => item.completed).length;
  const progress = activeItems.length === 0 ? 0 : (completedCount / activeItems.length) * 100;
  const selectedItem =
    selectedItemId === null
      ? null
      : (collection.value.items.find((item) => item.id === selectedItemId) ?? null);
  const purgeCandidate =
    purgeCandidateId === null
      ? null
      : (collection.value.items.find((item) => item.id === purgeCandidateId) ?? null);
  const orderedIds = filtered.map((item) => item.id);
  const manualReorderAvailable =
    sortMode === 'manual' &&
    filterIsDefault(filters) &&
    (completedBehavior !== 'collapse' || completedExpanded);

  const toggle = (item: ListItem) => {
    setBusyItemId(item.id);
    window.setTimeout(
      () => setBusyItemId((current) => (current === item.id ? null : current)),
      500,
    );
    void setListItemCompleted(repository, {
      actorUid,
      listId: list.id,
      role: list.currentUserRole,
      item,
      completed: !item.completed,
    }).catch((error: unknown) => {
      sync?.reportError(error);
      setBusyItemId(null);
      itemToaster.create({
        title: 'Não foi possível alterar o item.',
        description: mapItemErrorToMessage(error),
        type: 'error',
        closable: true,
      });
    });
  };

  const remove = (item: ListItem) => {
    setBusyItemId(item.id);
    void softDeleteListItem(repository, actorUid, list.id, list.currentUserRole, item)
      .then(() => {
        setSelectedItemId(null);
        itemToaster.create({
          title: 'Item removido.',
          description: 'Ele foi movido para a lixeira da lista.',
          type: 'success',
          closable: true,
          action: {
            label: 'Desfazer',
            onClick: () => {
              setBusyItemId(item.id);
              void restoreListItem(repository, actorUid, list.id, list.currentUserRole, item)
                .catch((error: unknown) => {
                  sync?.reportError(error);
                  itemToaster.create({
                    title: 'Não foi possível restaurar o item.',
                    description: mapItemErrorToMessage(error),
                    type: 'error',
                  });
                })
                .finally(() => setBusyItemId(null));
            },
          },
        });
      })
      .catch((error: unknown) => {
        sync?.reportError(error);
        itemToaster.create({
          title: 'Não foi possível remover o item.',
          description: mapItemErrorToMessage(error),
          type: 'error',
        });
      })
      .finally(() => setBusyItemId(null));
  };

  const restore = (item: ListItem) => {
    setBusyItemId(item.id);
    void restoreListItem(repository, actorUid, list.id, list.currentUserRole, item)
      .then(() => {
        setSelectedItemId(null);
        itemToaster.create({ title: 'Item restaurado.', type: 'success' });
      })
      .catch((error: unknown) => {
        sync?.reportError(error);
        itemToaster.create({
          title: 'Não foi possível restaurar o item.',
          description: mapItemErrorToMessage(error),
          type: 'error',
        });
      })
      .finally(() => setBusyItemId(null));
  };

  const reorder = (ids: readonly string[]) => {
    if (!manualReorderAvailable) return;
    setReordering(true);
    void reorderListItems(repository, {
      actorUid,
      listId: list.id,
      role: list.currentUserRole,
      orderedItemIds: ids,
    })
      .catch((error: unknown) => {
        sync?.reportError(error);
        itemToaster.create({
          title: 'Não foi possível salvar a ordenação.',
          description: mapItemErrorToMessage(error),
          type: 'error',
        });
      })
      .finally(() => setReordering(false));
  };

  const changeSortMode = (nextSortMode: SortMode) => {
    const previous = sortMode;
    setSortMode(nextSortMode);
    setSortSaving(true);
    void listRepository
      .updateList({
        listId: list.id,
        actorUid,
        changes: { sortMode: nextSortMode },
      })
      .catch((error: unknown) => {
        sync?.reportError(error);
        setSortMode(previous);
        itemToaster.create({
          title: 'Não foi possível alterar a ordenação.',
          description: mapItemErrorToMessage(error),
          type: 'error',
        });
      })
      .finally(() => setSortSaving(false));
  };

  const row = (item: ListItem, index: number, dragHandle?: React.ReactNode) => (
    <ListItemRow
      busy={busyItemId === item.id || reordering}
      canMoveDown={index < filtered.length - 1}
      canMoveUp={index > 0}
      dragHandle={dragHandle}
      editable={editable}
      item={item}
      key={item.id}
      manualOrder={sortMode === 'manual'}
      onDelete={remove}
      onMove={(movedItem, direction) =>
        reorder(moveItemByDirection(orderedIds, movedItem.id, direction))
      }
      onOpen={(openedItem) => setSelectedItemId(openedItem.id)}
      onToggle={toggle}
    />
  );

  if (collection.loading && collection.value.items.length === 0) {
    return <LoadingState label="Carregando itens" rows={7} />;
  }
  if (collection.error !== null) {
    return (
      <ErrorState
        description="Não foi possível carregar os itens desta lista."
        onRetry={collection.retry}
      />
    );
  }

  return (
    <Stack gap="5">
      <Stack
        bg="app.surface"
        borderColor="app.border"
        borderRadius="panel"
        borderWidth="1px"
        gap="4"
        p={{ base: '3', md: '4' }}
      >
        <QuickAddItem
          categories={references.value.categories}
          currentItems={activeItems}
          disabled={!canCreate}
          listId={list.id}
          role={list.currentUserRole}
        />

        <Flex
          align={{ base: 'stretch', sm: 'center' }}
          direction={{ base: 'column', sm: 'row' }}
          gap="4"
        >
          <Stack flex="1" gap="1">
            <Flex justify="space-between">
              <Text fontSize="sm" fontWeight="semibold">
                {completedCount} de {activeItems.length} concluídos
              </Text>
              <Text color="app.muted" fontSize="sm">
                {Math.round(progress)}%
              </Text>
            </Flex>
            <Progress.Root colorPalette="teal" size="sm" value={progress}>
              <Progress.Track>
                <Progress.Range />
              </Progress.Track>
            </Progress.Root>
          </Stack>
          {capabilities.supportsPrices ? (
            <HStack gap="4" justify={{ base: 'space-between', sm: 'end' }}>
              <Stack gap="0">
                <Text color="app.muted" fontSize="xs">
                  Estimado
                </Text>
                <Text fontWeight="semibold">~ {formatCurrency(prices.estimatedCents)}</Text>
              </Stack>
              <Stack gap="0">
                <Text color="app.muted" fontSize="xs">
                  Pago
                </Text>
                <Text fontWeight="semibold">{formatCurrency(prices.paidCents)}</Text>
              </Stack>
            </HStack>
          ) : null}
        </Flex>

        <Stack gap="2">
          <ItemFilterBar
            capabilities={capabilities}
            categories={references.value.categories}
            filters={filters}
            groupMode={groupMode}
            items={activeItems}
            onFiltersChange={setFilters}
            onGroupModeChange={setGroupMode}
            onSortModeChange={changeSortMode}
            sortMode={sortMode}
            sortModeEditable={list.currentUserRole === 'owner' && !sortSaving}
          />
          <ItemReferenceManager referenceData={references.value} />
        </Stack>

        {collection.value.fromCache || references.value.fromCache ? (
          <HStack color="app.muted" fontSize="sm" wrap="wrap">
            <Badge variant="subtle">Dados em cache</Badge>
            <Text>Verificando se há informações mais recentes.</Text>
          </HStack>
        ) : null}
        {collection.value.hasPendingWrites || references.value.hasPendingWrites ? (
          <Badge alignSelf="flex-start" colorPalette="orange" variant="subtle">
            Sincronizando alterações…
          </Badge>
        ) : null}
        {references.error !== null ? (
          <Text color="app.warning" fontSize="sm" role="status">
            Categorias, unidades ou tags podem estar incompletas.{' '}
            <Button onClick={references.retry} size="xs" variant="ghost">
              Tentar novamente
            </Button>
          </Text>
        ) : null}
      </Stack>

      {sortMode === 'manual' && !manualReorderAvailable ? (
        <Text bg="app.subtle" borderRadius="control" color="app.muted" fontSize="sm" p="3">
          Limpe os filtros e expanda os concluídos para reordenar todos os itens sem perder
          posições.
        </Text>
      ) : null}

      {activeItems.length === 0 ? (
        <EmptyState
          compact
          description={
            canCreate
              ? 'Digite acima para pesquisar ou criar seu primeiro item.'
              : 'Quem pode editar a lista poderá adicionar itens aqui.'
          }
          title="Nenhum item aqui ainda"
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          action={
            <Button onClick={() => setFilters(DEFAULT_ITEM_FILTERS)} variant="outline">
              Limpar filtros
            </Button>
          }
          compact
          description="Tente outro termo ou remova filtros."
          title="Nenhum item encontrado"
        />
      ) : manualReorderAvailable ? (
        <Box borderColor="app.border" borderRadius="panel" borderWidth="1px" overflow="hidden">
          <AccessibleSortableItems
            disabled={!editable || reordering}
            items={filtered}
            onReorder={reorder}
          >
            {(item, index, handle) => row(item, index, handle)}
          </AccessibleSortableItems>
        </Box>
      ) : (
        <Stack gap="5">
          {groups.map((group) => (
            <Stack gap="2" key={group.key}>
              {group.label.length > 0 ? (
                <Text
                  color="app.muted"
                  fontSize="sm"
                  fontWeight="bold"
                  letterSpacing="wide"
                  px="2"
                  textTransform="uppercase"
                >
                  {group.label}
                </Text>
              ) : null}
              <Box
                borderColor="app.border"
                borderRadius="panel"
                borderWidth="1px"
                overflow="hidden"
              >
                {group.items.map((item) => row(item, filtered.indexOf(item)))}
              </Box>
            </Stack>
          ))}
        </Stack>
      )}

      {completedBehavior === 'collapse' && collapsedCompletedCount > 0 ? (
        <Button
          alignSelf="flex-start"
          onClick={() => setCompletedExpanded((current) => !current)}
          variant="ghost"
        >
          {completedExpanded ? (
            <ChevronUp aria-hidden="true" />
          ) : (
            <ChevronDown aria-hidden="true" />
          )}
          {completedExpanded ? 'Ocultar' : 'Mostrar'} {collapsedCompletedCount}{' '}
          {collapsedCompletedCount === 1 ? 'concluído' : 'concluídos'}
        </Button>
      ) : null}

      {deletedItems.length > 0 ? (
        <Collapsible.Root
          onOpenChange={({ open }) => setRemovedExpanded(open)}
          open={removedExpanded}
        >
          <Collapsible.Trigger asChild>
            <Button variant="ghost">
              <Trash2 aria-hidden="true" /> Itens removidos ({deletedItems.length})
              {removedExpanded ? (
                <ChevronUp aria-hidden="true" />
              ) : (
                <ChevronDown aria-hidden="true" />
              )}
            </Button>
          </Collapsible.Trigger>
          <Collapsible.Content>
            <Box borderColor="app.border" borderRadius="panel" borderWidth="1px" overflow="hidden">
              {deletedItems.map((item) => (
                <ListItemRow
                  busy={busyItemId === item.id}
                  editable={hasListPermission(list.currentUserRole, 'item:delete')}
                  item={item}
                  key={item.id}
                  onDelete={() => undefined}
                  onOpen={(openedItem) => setSelectedItemId(openedItem.id)}
                  onRestore={restore}
                  onToggle={() => undefined}
                />
              ))}
            </Box>
          </Collapsible.Content>
        </Collapsible.Root>
      ) : null}

      <ItemDetailsDrawer
        item={selectedItem}
        listId={list.id}
        listType={list.type}
        onClose={() => setSelectedItemId(null)}
        onDelete={remove}
        onPurge={(item) => setPurgeCandidateId(item.id)}
        onRestore={restore}
        open={selectedItem !== null}
        referenceData={references.value}
        role={list.currentUserRole}
      />

      <ConfirmDialog
        confirming={busyItemId === purgeCandidateId}
        description={`“${purgeCandidate?.name ?? 'Este item'}” será apagado definitivamente e não poderá ser restaurado.`}
        onCancel={() => setPurgeCandidateId(null)}
        onConfirm={() => {
          if (purgeCandidate === null) return;
          setBusyItemId(purgeCandidate.id);
          void purgeListItem(repository, actorUid, list.id, list.currentUserRole, purgeCandidate)
            .then(() => {
              setSelectedItemId(null);
              setPurgeCandidateId(null);
              itemToaster.create({ title: 'Item excluído permanentemente.', type: 'success' });
            })
            .catch((error: unknown) => {
              sync?.reportError(error);
              itemToaster.create({
                title: 'Não foi possível excluir o item.',
                description: mapItemErrorToMessage(error),
                type: 'error',
              });
            })
            .finally(() => setBusyItemId(null));
        }}
        open={purgeCandidate !== null}
        title="Excluir permanentemente?"
      />
    </Stack>
  );
}
