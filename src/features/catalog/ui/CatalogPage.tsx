import {
  Badge,
  Button,
  Flex,
  HStack,
  Input,
  NativeSelect,
  SimpleGrid,
  Stack,
  Text,
} from '@chakra-ui/react';
import { Archive, PackageOpen, Plus, Search, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/shared/components';
import { useSyncSource } from '@/features/sync';
import type { CatalogItem } from '@/shared/types';
import { mapErrorToMessage } from '@/shared/utils';

import {
  restoreDeletedPersonalCatalogItem,
  saveGlobalCatalogItemAsFavorite,
  setPersonalCatalogItemArchived,
  setPersonalCatalogItemFavorite,
  softDeletePersonalCatalogItem,
} from '../application';
import {
  deriveFrequentCatalogItems,
  filterCatalogItems,
  type CatalogArchiveFilter,
  type CatalogTab,
} from '../domain';
import { CatalogEditorDialog, type CatalogEditorMode } from './CatalogEditorDialog';
import { useCatalogFeature } from './CatalogFeatureContext';
import { CatalogItemCard } from './CatalogItemCard';
import { catalogToaster } from './catalogToaster';
import {
  useCatalogCollection,
  useCatalogReferenceData,
  useCatalogUsage,
  useDebouncedValue,
} from './useCatalogData';

const TAB_OPTIONS: readonly { value: CatalogTab; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'favorites', label: 'Favoritos' },
  { value: 'personal', label: 'Meus itens' },
];

export function CatalogPage() {
  const { actorUid, personalRepository } = useCatalogFeature();
  const [searchParams] = useSearchParams();
  const routeQuery = (searchParams.get('query') ?? '').slice(0, 120);
  const [query, setQuery] = useState(routeQuery);
  const [tab, setTab] = useState<CatalogTab>('all');
  const [archive, setArchive] = useState<CatalogArchiveFilter>('active');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<CatalogEditorMode | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const debouncedQuery = useDebouncedValue(query, 250);
  const collection = useCatalogCollection(debouncedQuery, archive === 'archived');
  const referenceData = useCatalogReferenceData();
  const usage = useCatalogUsage();

  useEffect(() => setQuery(routeQuery), [routeQuery]);

  useSyncSource('catalog:items', collection, !collection.loading);
  useSyncSource('catalog:references', referenceData, !referenceData.loading);
  useSyncSource('catalog:usage', usage, !usage.loading);

  const visibleItems = useMemo(
    () =>
      filterCatalogItems(collection.items, {
        tab,
        archive,
        query,
        categoryId,
      }),
    [archive, categoryId, collection.items, query, tab],
  );
  const frequentItems = useMemo(
    () => deriveFrequentCatalogItems(collection.items, usage.value),
    [collection.items, usage.value],
  );
  const categories = useMemo(
    () =>
      [...referenceData.value.personalCategories, ...referenceData.value.globalCategories]
        .filter((category) => !category.archived && category.deletedAt == null)
        .filter(
          (category, index, all) =>
            all.findIndex((candidate) => candidate.id === category.id) === index,
        )
        .sort((left, right) => left.normalizedName.localeCompare(right.normalizedName, 'pt-BR')),
    [referenceData.value.globalCategories, referenceData.value.personalCategories],
  );
  const categoryNames = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories],
  );

  const runMutation = async (
    item: CatalogItem,
    action: () => Promise<void>,
    successTitle: string,
  ) => {
    setBusyKey(`${item.source}:${item.id}`);
    try {
      await action();
      catalogToaster.create({ title: successTitle, type: 'success', closable: true });
    } catch (error: unknown) {
      catalogToaster.create({
        title: 'Não foi possível concluir a ação.',
        description: mapErrorToMessage(error),
        type: 'error',
        closable: true,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const favorite = (item: CatalogItem) => {
    if (item.source === 'global') {
      void runMutation(
        item,
        async () => {
          await saveGlobalCatalogItemAsFavorite(personalRepository, actorUid, item);
        },
        'Item salvo nos favoritos.',
      );
      return;
    }
    void runMutation(
      item,
      () =>
        setPersonalCatalogItemFavorite(personalRepository, actorUid, item, item.favorite !== true),
      item.favorite === true ? 'Item removido dos favoritos.' : 'Item adicionado aos favoritos.',
    );
  };

  const archiveItem = (item: CatalogItem) => {
    void runMutation(
      item,
      () => setPersonalCatalogItemArchived(personalRepository, actorUid, item, !item.archived),
      item.archived ? 'Item desarquivado.' : 'Item arquivado.',
    );
  };

  const deleteItem = (item: CatalogItem) => {
    setBusyKey(`${item.source}:${item.id}`);
    void softDeletePersonalCatalogItem(personalRepository, actorUid, item)
      .then(() => {
        catalogToaster.create({
          title: 'Item removido.',
          description: 'Ele permanece recuperável na lixeira durante o período de retenção.',
          type: 'success',
          closable: true,
          action: {
            label: 'Desfazer',
            onClick: () => {
              void restoreDeletedPersonalCatalogItem(personalRepository, actorUid, item).catch(
                (error: unknown) => {
                  catalogToaster.create({
                    title: 'Não foi possível restaurar o item.',
                    description: mapErrorToMessage(error),
                    type: 'error',
                    closable: true,
                  });
                },
              );
            },
          },
        });
      })
      .catch((error: unknown) => {
        catalogToaster.create({
          title: 'Não foi possível remover o item.',
          description: mapErrorToMessage(error),
          type: 'error',
          closable: true,
        });
      })
      .finally(() => setBusyKey(null));
  };

  const blockingError = collection.error ?? referenceData.error;
  const showFrequent =
    archive === 'active' && tab === 'all' && query.trim().length === 0 && frequentItems.length > 0;

  return (
    <Stack gap="6">
      <PageHeader
        actions={
          <Button
            colorPalette="teal"
            onClick={() => setEditorMode({ kind: 'create' })}
            width={{ base: 'full', md: 'auto' }}
          >
            <Plus aria-hidden="true" />
            Criar item
          </Button>
        }
        description="Produtos globais e referências pessoais reutilizáveis em qualquer lista."
        title="Catálogo"
      />

      <Stack
        bg="app.surface"
        borderColor="app.border"
        borderRadius="panel"
        borderWidth="1px"
        gap="4"
        p={{ base: '4', md: '5' }}
      >
        <Flex gap="2" overflowX="auto" pb="1">
          {TAB_OPTIONS.map((option) => (
            <Button
              aria-pressed={tab === option.value}
              colorPalette="teal"
              flexShrink="0"
              key={option.value}
              onClick={() => setTab(option.value)}
              size="sm"
              variant={tab === option.value ? 'solid' : 'outline'}
            >
              {option.label}
            </Button>
          ))}
          <Button
            aria-pressed={archive === 'archived'}
            flexShrink="0"
            onClick={() => setArchive((current) => (current === 'active' ? 'archived' : 'active'))}
            size="sm"
            variant={archive === 'archived' ? 'solid' : 'outline'}
          >
            <Archive aria-hidden="true" />
            Arquivados
          </Button>
        </Flex>

        <Flex direction={{ base: 'column', md: 'row' }} gap="3">
          <HStack flex="1" gap="2">
            <Search aria-hidden="true" size={18} />
            <Input
              aria-label="Pesquisar catálogo"
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder="Buscar por nome, alias, tag ou unidade"
              value={query}
            />
          </HStack>
          <NativeSelect.Root width={{ base: 'full', md: '16rem' }}>
            <NativeSelect.Field
              aria-label="Filtrar por categoria"
              onChange={(event) => setCategoryId(event.currentTarget.value || null)}
              value={categoryId ?? ''}
            >
              <option value="">Todas as categorias</option>
              {categories.map((category) => (
                <option key={`${category.source}:${category.id}`} value={category.id}>
                  {category.name}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Flex>

        {collection.fromCache || referenceData.fromCache ? (
          <HStack color="app.muted" fontSize="sm" wrap="wrap">
            <Badge variant="subtle">Dados em cache</Badge>
            <Text>O catálogo continua disponível; novidades podem aguardar a rede.</Text>
          </HStack>
        ) : null}
        {collection.hasPendingWrites || referenceData.hasPendingWrites ? (
          <Badge alignSelf="flex-start" colorPalette="orange" variant="subtle">
            Sincronizando alterações…
          </Badge>
        ) : null}
      </Stack>

      {showFrequent ? (
        <Stack gap="3">
          <HStack gap="2">
            <Sparkles aria-hidden="true" color="currentColor" size={18} />
            <Text as="h2" fontSize="lg" fontWeight="semibold">
              Usados frequentemente
            </Text>
          </HStack>
          <Flex gap="2" overflowX="auto" pb="1">
            {frequentItems.map(({ item, occurrenceCount }) => (
              <Button
                flexShrink="0"
                height="auto"
                key={`${item.source}:${item.id}`}
                onClick={() =>
                  setEditorMode(
                    item.source === 'global'
                      ? { kind: 'copy', source: item }
                      : { kind: 'edit', item },
                  )
                }
                px="4"
                py="3"
                variant="outline"
              >
                <Stack align="flex-start" gap="0">
                  <Text fontWeight="semibold">{item.name}</Text>
                  <Text color="app.muted" fontSize="xs">
                    {occurrenceCount} {occurrenceCount === 1 ? 'uso' : 'usos'}
                  </Text>
                </Stack>
              </Button>
            ))}
          </Flex>
        </Stack>
      ) : null}

      {collection.loading && collection.items.length === 0 ? (
        <LoadingState label="Carregando catálogo" rows={6} variant="cards" />
      ) : blockingError !== null ? (
        <ErrorState
          description="Não foi possível carregar o catálogo e seus dados auxiliares."
          onRetry={() => {
            collection.retry();
            referenceData.retry();
          }}
        />
      ) : visibleItems.length === 0 ? (
        <EmptyState
          action={
            tab !== 'all' || archive === 'archived' || query.length > 0 ? undefined : (
              <Button colorPalette="teal" onClick={() => setEditorMode({ kind: 'create' })}>
                Criar primeiro item
              </Button>
            )
          }
          description={
            archive === 'archived'
              ? 'Itens arquivados permanecem preservados e podem ser restaurados.'
              : query.length > 0
                ? 'Tente outro termo, alias ou remova os filtros.'
                : tab === 'favorites'
                  ? 'Use a estrela em qualquer item para encontrá-lo rapidamente aqui.'
                  : 'Crie uma referência pessoal para começar.'
          }
          icon={PackageOpen}
          title={
            archive === 'archived'
              ? 'Nenhum item arquivado'
              : query.length > 0
                ? 'Nenhum item encontrado'
                : tab === 'favorites'
                  ? 'Nenhum favorito ainda'
                  : 'Seu catálogo está vazio'
          }
        />
      ) : (
        <>
          <Text aria-live="polite" color="app.muted" fontSize="sm">
            {visibleItems.length}{' '}
            {visibleItems.length === 1 ? 'item encontrado' : 'itens encontrados'}
          </Text>
          <SimpleGrid columns={{ base: 1, lg: 2 }} gap="4">
            {visibleItems.map((item) => (
              <CatalogItemCard
                busy={busyKey === `${item.source}:${item.id}`}
                categoryName={
                  item.categoryId == null ? undefined : categoryNames.get(item.categoryId)
                }
                item={item}
                key={`${item.source}:${item.id}`}
                onArchive={archiveItem}
                onCopy={(source) => setEditorMode({ kind: 'copy', source })}
                onDelete={deleteItem}
                onEdit={(personalItem) => setEditorMode({ kind: 'edit', item: personalItem })}
                onFavorite={favorite}
              />
            ))}
          </SimpleGrid>
          {collection.hasMore ? (
            <Button alignSelf="center" onClick={collection.loadMore} variant="outline">
              Carregar mais
            </Button>
          ) : null}
        </>
      )}

      {editorMode !== null ? (
        <CatalogEditorDialog
          mode={editorMode}
          onClose={() => setEditorMode(null)}
          onSaved={() => {
            setEditorMode(null);
            catalogToaster.create({
              title: editorMode.kind === 'edit' ? 'Item atualizado.' : 'Item criado.',
              type: 'success',
              closable: true,
            });
          }}
          referenceData={referenceData.value}
        />
      ) : null}
    </Stack>
  );
}
