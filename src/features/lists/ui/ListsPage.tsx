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
import { Archive, Plus, Search, Tags } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';

import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/shared/components';

import {
  DEFAULT_LIST_FILTER,
  filterAndSortLists,
  type ListOrder,
  type ListScope,
  type ListStatusFilter,
} from '../domain';
import { ListCard } from './ListCard';
import { useListFeature } from './ListFeatureContext';
import { useAccessibleLists } from './useListRepository';

const SCOPE_OPTIONS: readonly { value: ListScope; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'owned', label: 'Minhas' },
  { value: 'shared', label: 'Compartilhadas' },
];

function isListScope(value: string | null): value is ListScope {
  return value === 'all' || value === 'owned' || value === 'shared';
}

export function ListsPage() {
  const { actorDisplayName, actorUid } = useListFeature();
  const collection = useAccessibleLists();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedScope = searchParams.get('scope');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<ListStatusFilter>('current');
  const [order, setOrder] = useState<ListOrder>(DEFAULT_LIST_FILTER.order);
  const scope = isListScope(requestedScope) ? requestedScope : DEFAULT_LIST_FILTER.scope;
  const firstName = actorDisplayName?.trim().split(/\s+/u)[0] ?? null;

  const lists = useMemo(
    () =>
      filterAndSortLists(collection.value.lists, actorUid, {
        scope,
        status,
        order,
        query,
      }),
    [actorUid, collection.value.lists, order, query, scope, status],
  );

  const setScope = (nextScope: ListScope) => {
    const next = new URLSearchParams(searchParams);
    if (nextScope === 'all') next.delete('scope');
    else next.set('scope', nextScope);
    setSearchParams(next, { replace: true });
  };

  return (
    <Stack gap="6">
      {firstName ? (
        <Text color="app.muted" fontSize={{ base: 'md', md: 'lg' }}>
          Olá, {firstName}
        </Text>
      ) : null}
      <PageHeader
        actions={
          <Flex direction={{ base: 'column-reverse', sm: 'row' }} gap="2">
            <Button asChild variant="outline" width={{ base: 'full', md: 'auto' }}>
              <RouterLink to="/app/settings/list-categories">
                <Tags aria-hidden="true" />
                Categorias
              </RouterLink>
            </Button>
            <Button asChild colorPalette="teal" width={{ base: 'full', md: 'auto' }}>
              <RouterLink to="/app/lists/new">
                <Plus aria-hidden="true" />
                Nova lista
              </RouterLink>
            </Button>
          </Flex>
        }
        description="Organize compras, desejos, presentes e tudo o que importa."
        title="Minhas listas"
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
          {SCOPE_OPTIONS.map((option) => (
            <Button
              aria-pressed={scope === option.value}
              colorPalette="teal"
              flexShrink="0"
              key={option.value}
              onClick={() => setScope(option.value)}
              size="sm"
              variant={scope === option.value ? 'solid' : 'outline'}
            >
              {option.label}
            </Button>
          ))}
          <Button
            aria-pressed={status === 'archived'}
            colorPalette="gray"
            flexShrink="0"
            onClick={() =>
              setStatus((current) => (current === 'archived' ? 'current' : 'archived'))
            }
            size="sm"
            variant={status === 'archived' ? 'solid' : 'outline'}
          >
            <Archive aria-hidden="true" />
            Arquivadas
          </Button>
        </Flex>

        <Flex direction={{ base: 'column', md: 'row' }} gap="3">
          <HStack flex="1" gap="2" position="relative">
            <Search aria-hidden="true" color="currentColor" size={18} />
            <Input
              aria-label="Pesquisar listas"
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder="Buscar por nome ou categoria"
              value={query}
            />
          </HStack>
          <NativeSelect.Root width={{ base: 'full', md: '14rem' }}>
            <NativeSelect.Field
              aria-label="Ordenar listas"
              onChange={(event) => setOrder(event.currentTarget.value as ListOrder)}
              value={order}
            >
              <option value="updated_desc">Atualizadas recentemente</option>
              <option value="created_desc">Criadas recentemente</option>
              <option value="name_asc">Nome (A–Z)</option>
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </Flex>

        {collection.value.fromCache ? (
          <HStack color="app.muted" fontSize="sm">
            <Badge colorPalette="gray" variant="subtle">
              Dados em cache
            </Badge>
            <Text>Pode haver informações mais recentes aguardando a rede.</Text>
          </HStack>
        ) : null}
      </Stack>

      {collection.loading && collection.value.lists.length === 0 ? (
        <LoadingState label="Carregando listas" rows={5} variant="cards" />
      ) : collection.error !== null ? (
        <ErrorState onRetry={collection.retry} />
      ) : lists.length === 0 ? (
        <EmptyState
          action={
            query.length === 0 && status !== 'archived' ? (
              <Button asChild colorPalette="teal">
                <RouterLink to="/app/lists/new">Criar primeira lista</RouterLink>
              </Button>
            ) : undefined
          }
          description={
            query.length > 0
              ? 'Tente outro nome ou remova os filtros.'
              : status === 'archived'
                ? 'Listas arquivadas continuam acessíveis aqui.'
                : 'Crie uma para começar.'
          }
          title={query.length > 0 ? 'Nenhuma lista encontrada' : 'Você ainda não tem listas aqui'}
        />
      ) : (
        <>
          <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} gap="4">
            {lists.map((list) => (
              <ListCard key={list.id} list={list} />
            ))}
          </SimpleGrid>
          {collection.value.hasMore ? (
            <Button alignSelf="center" onClick={collection.loadMore} variant="outline">
              Carregar mais
            </Button>
          ) : null}
        </>
      )}
    </Stack>
  );
}
