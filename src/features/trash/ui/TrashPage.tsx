import { Badge, Button, Flex, Heading, HStack, NativeSelect, Stack, Text } from '@chakra-ui/react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import {
  purgePersonalCatalogItem,
  restoreDeletedPersonalCatalogItem,
} from '@/features/catalog/application/catalogUseCases';
import { useCatalogFeature } from '@/features/catalog/ui/CatalogFeatureContext';
import { usePersonalCatalogTrash } from '@/features/catalog/ui/useCatalogData';
import { purgeListItem, restoreListItem } from '@/features/items/application/itemUseCases';
import { useItemFeature } from '@/features/items/ui/ItemFeatureContext';
import { useListItems } from '@/features/items/ui/useItemData';
import type { ListSummary } from '@/features/lists/domain/listFilters';
import { getTrashDaysRemaining } from '@/features/lists/domain/listLifecycle';
import { ListsTrashPage } from '@/features/lists/ui/ListsTrashPage';
import { useAccessibleLists } from '@/features/lists/ui/useListRepository';
import { useSyncSource } from '@/features/sync/ui/useSyncSource';
import { ConfirmDialog, EmptyState, ErrorState, LoadingState } from '@/shared/components';
import type { CatalogItem, DomainTimestamp, ListItem } from '@/shared/types';
import { formatDatePtBr, mapErrorToMessage } from '@/shared/utils';

function RetentionBadge({ deletedAt }: { readonly deletedAt: DomainTimestamp }) {
  const daysRemaining = getTrashDaysRemaining(deletedAt);
  return (
    <Badge colorPalette={daysRemaining <= 1 ? 'red' : 'gray'} variant="subtle">
      {daysRemaining === 0
        ? 'Retenção expirada'
        : daysRemaining === 1
          ? '1 dia restante'
          : `${daysRemaining} dias restantes`}
    </Badge>
  );
}

function TrashEntry({
  busy,
  canPurge,
  canRestore,
  deletedAt,
  name,
  onPurge,
  onRestore,
  subtitle,
}: {
  readonly busy: boolean;
  readonly canPurge: boolean;
  readonly canRestore: boolean;
  readonly deletedAt: DomainTimestamp;
  readonly name: string;
  readonly onPurge: () => void;
  readonly onRestore: () => void;
  readonly subtitle: string;
}) {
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
      p={{ base: '4', md: '5' }}
    >
      <Stack gap="1" minW="0">
        <HStack wrap="wrap">
          <Text fontWeight="semibold" lineClamp="1">
            {name}
          </Text>
          <RetentionBadge deletedAt={deletedAt} />
        </HStack>
        <Text color="app.muted" fontSize="sm">
          {subtitle} · removido em {formatDatePtBr(deletedAt)}
        </Text>
      </Stack>
      {canRestore || canPurge ? (
        <Flex direction={{ base: 'column', sm: 'row' }} gap="2">
          {canRestore ? (
            <Button loading={busy} onClick={onRestore} size="sm" variant="outline">
              <RotateCcw aria-hidden="true" /> Restaurar
            </Button>
          ) : null}
          {canPurge ? (
            <Button colorPalette="red" onClick={onPurge} size="sm" variant="outline">
              <Trash2 aria-hidden="true" /> Excluir permanentemente
            </Button>
          ) : null}
        </Flex>
      ) : (
        <Text color="app.muted" fontSize="sm">
          Somente leitura
        </Text>
      )}
    </Flex>
  );
}

function RemovedItemsForList({ list }: { readonly list: ListSummary }) {
  const { actorUid, repository } = useItemFeature();
  const collection = useListItems(list.id);
  useSyncSource(`trash:items:${list.id}`, collection.value, !collection.loading);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<ListItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const deletedItems = collection.value.items.filter((item) => item.deletedAt != null);
  const canRestore = list.currentUserRole !== 'viewer';
  const canPurge = list.currentUserRole === 'owner';

  const restore = async (item: ListItem) => {
    setBusyId(item.id);
    setError(null);
    setMessage(null);
    try {
      await restoreListItem(repository, actorUid, list.id, list.currentUserRole, item);
      setMessage('Item restaurado.');
    } catch (cause: unknown) {
      setError(mapErrorToMessage(cause));
    } finally {
      setBusyId(null);
    }
  };

  const purge = async () => {
    if (purgeTarget === null) return;
    setBusyId(purgeTarget.id);
    setError(null);
    try {
      await purgeListItem(repository, actorUid, list.id, list.currentUserRole, purgeTarget);
      setMessage('Item excluído permanentemente.');
      setPurgeTarget(null);
    } catch (cause: unknown) {
      setError(mapErrorToMessage(cause));
    } finally {
      setBusyId(null);
    }
  };

  if (collection.loading && collection.value.items.length === 0) {
    return <LoadingState label="Carregando itens removidos" rows={3} />;
  }
  if (collection.error !== null) return <ErrorState onRetry={collection.retry} />;

  return (
    <Stack gap="3">
      {error !== null ? (
        <Text color="app.danger" role="alert">
          {error}
        </Text>
      ) : null}
      {message !== null ? (
        <Text aria-live="polite" color="app.accent" fontSize="sm">
          {message}
        </Text>
      ) : null}
      {deletedItems.length === 0 ? (
        <EmptyState
          compact
          description="Escolha outra lista ou remova um item para encontrá-lo aqui."
          title="Nenhum item removido nesta lista"
        />
      ) : (
        deletedItems.map((item) => {
          const deletedAt = item.deletedAt;
          if (deletedAt == null) return null;
          return (
            <TrashEntry
              busy={busyId === item.id}
              canPurge={canPurge}
              canRestore={canRestore}
              deletedAt={deletedAt}
              key={item.id}
              name={item.name}
              onPurge={() => setPurgeTarget(item)}
              onRestore={() => void restore(item)}
              subtitle={`Item de ${list.name}`}
            />
          );
        })
      )}
      <ConfirmDialog
        confirmLabel="Excluir permanentemente"
        confirming={purgeTarget !== null && busyId === purgeTarget.id}
        description={
          purgeTarget === null
            ? ''
            : `“${purgeTarget.name}” será removido sem alterar o histórico de compras. Esta ação não pode ser desfeita.`
        }
        onCancel={() => setPurgeTarget(null)}
        onConfirm={() => void purge()}
        open={purgeTarget !== null}
        title="Excluir item permanentemente?"
      />
    </Stack>
  );
}

function RemovedListItemsTrash() {
  const lists = useAccessibleLists(100);
  const activeLists = useMemo(
    () => lists.value.lists.filter((list) => list.deletedAt == null),
    [lists.value.lists],
  );
  const [selectedListId, setSelectedListId] = useState('');

  const effectiveSelectedListId = activeLists.some((list) => list.id === selectedListId)
    ? selectedListId
    : (activeLists[0]?.id ?? '');
  const selectedList = activeLists.find((list) => list.id === effectiveSelectedListId) ?? null;

  return (
    <Stack gap="3">
      <Stack gap="1">
        <Heading as="h2" fontSize="lg">
          Itens removidos das listas
        </Heading>
        <Text color="app.muted" fontSize="sm">
          Selecione uma lista para restaurar seus itens sem misturar dados de listas diferentes.
        </Text>
      </Stack>
      {lists.loading && activeLists.length === 0 ? (
        <LoadingState label="Carregando listas com itens" rows={2} />
      ) : lists.error !== null ? (
        <ErrorState onRetry={lists.retry} />
      ) : activeLists.length === 0 ? (
        <EmptyState
          compact
          description="Crie ou restaure uma lista para consultar itens removidos."
          title="Nenhuma lista ativa"
        />
      ) : (
        <>
          <NativeSelect.Root maxW="md">
            <NativeSelect.Field
              aria-label="Lista dos itens removidos"
              onChange={(event) => setSelectedListId(event.currentTarget.value)}
              value={effectiveSelectedListId}
            >
              {activeLists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          {selectedList === null ? null : <RemovedItemsForList list={selectedList} />}
          {lists.value.hasMore ? (
            <Button alignSelf="flex-start" onClick={lists.loadMore} variant="outline">
              Carregar mais listas
            </Button>
          ) : null}
        </>
      )}
    </Stack>
  );
}

function PersonalCatalogTrash() {
  const { actorUid, personalRepository } = useCatalogFeature();
  const trash = usePersonalCatalogTrash();
  useSyncSource('trash:personal-catalog', trash, !trash.loading);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [purgeTarget, setPurgeTarget] = useState<CatalogItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const restore = async (item: CatalogItem) => {
    setBusyId(item.id);
    setError(null);
    setMessage(null);
    try {
      await restoreDeletedPersonalCatalogItem(personalRepository, actorUid, item);
      setMessage('Item do catálogo restaurado.');
    } catch (cause: unknown) {
      setError(mapErrorToMessage(cause));
    } finally {
      setBusyId(null);
    }
  };

  const purge = async () => {
    if (purgeTarget === null) return;
    setBusyId(purgeTarget.id);
    setError(null);
    try {
      await purgePersonalCatalogItem(personalRepository, actorUid, purgeTarget);
      setMessage('Item do catálogo excluído permanentemente.');
      setPurgeTarget(null);
    } catch (cause: unknown) {
      setError(mapErrorToMessage(cause));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Stack gap="3">
      <Stack gap="1">
        <Heading as="h2" fontSize="lg">
          Itens removidos do catálogo
        </Heading>
        <Text color="app.muted" fontSize="sm">
          Snapshots que já estão em listas ou no histórico não são alterados.
        </Text>
      </Stack>
      {error !== null ? (
        <Text color="app.danger" role="alert">
          {error}
        </Text>
      ) : null}
      {message !== null ? (
        <Text aria-live="polite" color="app.accent" fontSize="sm">
          {message}
        </Text>
      ) : null}
      {trash.loading && trash.items.length === 0 ? (
        <LoadingState label="Carregando itens do catálogo removidos" rows={3} />
      ) : trash.error !== null ? (
        <ErrorState onRetry={trash.retry} />
      ) : trash.items.length === 0 ? (
        <EmptyState
          compact
          description="Itens pessoais removidos do catálogo aparecerão aqui."
          title="Nenhum item de catálogo removido"
        />
      ) : (
        trash.items.map((item) => {
          const deletedAt = item.deletedAt;
          if (deletedAt == null) return null;
          return (
            <TrashEntry
              busy={busyId === item.id}
              canPurge
              canRestore
              deletedAt={deletedAt}
              key={item.id}
              name={item.name}
              onPurge={() => setPurgeTarget(item)}
              onRestore={() => void restore(item)}
              subtitle="Item pessoal do catálogo"
            />
          );
        })
      )}
      {trash.hasMore ? (
        <Button alignSelf="flex-start" onClick={trash.loadMore} variant="outline">
          Carregar mais itens removidos
        </Button>
      ) : null}
      <ConfirmDialog
        confirmLabel="Excluir permanentemente"
        confirming={purgeTarget !== null && busyId === purgeTarget.id}
        description={
          purgeTarget === null
            ? ''
            : `“${purgeTarget.name}” será removido do seu catálogo. Listas e históricos manterão seus snapshots. Esta ação não pode ser desfeita.`
        }
        onCancel={() => setPurgeTarget(null)}
        onConfirm={() => void purge()}
        open={purgeTarget !== null}
        title="Excluir item do catálogo permanentemente?"
      />
    </Stack>
  );
}

export function TrashPage() {
  return (
    <ListsTrashPage>
      <RemovedListItemsTrash />
      <PersonalCatalogTrash />
    </ListsTrashPage>
  );
}
