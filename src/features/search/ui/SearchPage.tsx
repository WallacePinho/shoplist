import { Badge, Box, Button, HStack, IconButton, Input, Stack, Text } from '@chakra-ui/react';
import { Search, X } from 'lucide-react';
import { useState } from 'react';

import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/shared/components';

import { MIN_SEARCH_QUERY_LENGTH } from '../application';
import {
  CatalogSearchResultRow,
  HistorySearchResultRow,
  ListSearchResultRow,
  SearchResultSection,
} from './SearchResultSection';
import { useDebouncedSearchQuery, useGlobalSearch } from './useGlobalSearch';

export interface SearchPageProps {
  readonly debounceMilliseconds?: number;
}

export function SearchPage({ debounceMilliseconds = 300 }: SearchPageProps) {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedSearchQuery(query, debounceMilliseconds);
  const search = useGlobalSearch(debouncedQuery);
  const waitingForDebounce = query !== debouncedQuery;
  const resultCount =
    (search.page?.lists.results.length ?? 0) +
    (search.page?.catalog.results.length ?? 0) +
    (search.page?.history.results.length ?? 0);
  const hasMoreResults =
    search.page !== null &&
    (search.page.lists.nextCursor !== null ||
      search.page.catalog.nextCursor !== null ||
      search.page.history.nextCursor !== null);

  return (
    <Stack gap="6">
      <PageHeader
        description="Encontre listas autorizadas, itens do catálogo e compras anteriores em um só lugar."
        title="Buscar"
      />

      <Stack
        bg="app.surface"
        borderColor="app.border"
        borderRadius="panel"
        borderWidth="1px"
        gap="3"
        p={{ base: '4', md: '5' }}
      >
        <HStack gap="2">
          <Search aria-hidden="true" size={20} />
          <Input
            aria-label="Pesquisa global"
            autoComplete="off"
            maxLength={120}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder="Ex.: arroz, air fryer, compras agosto"
            type="search"
            value={query}
          />
          {query.length > 0 ? (
            <IconButton aria-label="Limpar pesquisa" onClick={() => setQuery('')} variant="ghost">
              <X aria-hidden="true" />
            </IconButton>
          ) : null}
        </HStack>
        <HStack color="app.muted" fontSize="sm" justify="space-between" wrap="wrap">
          <Text aria-live="polite">
            {waitingForDebounce
              ? 'Aguardando você terminar de digitar…'
              : search.canSearch
                ? search.loading
                  ? 'Pesquisando…'
                  : `${resultCount} ${resultCount === 1 ? 'resultado encontrado' : 'resultados encontrados'}`
                : `Digite pelo menos ${MIN_SEARCH_QUERY_LENGTH} caracteres.`}
          </Text>
          {search.page?.fromCache ? <Badge variant="subtle">Resultados em cache</Badge> : null}
        </HStack>
      </Stack>

      {!search.canSearch ? (
        <EmptyState
          description="A busca ignora maiúsculas, minúsculas e acentos e também considera aliases do catálogo."
          icon={Search}
          title="O que você procura?"
        />
      ) : waitingForDebounce || search.loading ? (
        <Box
          bg="app.surface"
          borderColor="app.border"
          borderRadius="panel"
          borderWidth="1px"
          px="4"
        >
          <LoadingState label="Pesquisando listas, catálogo e histórico" rows={6} />
        </Box>
      ) : search.error !== null && search.page === null ? (
        <ErrorState
          description="Não foi possível concluir a pesquisa. Seus dados continuam protegidos."
          onRetry={search.retry}
          title="Não foi possível buscar"
        />
      ) : search.page !== null && resultCount === 0 && !hasMoreResults ? (
        <EmptyState
          description={`Não encontramos listas, itens ou compras anteriores para “${query.trim()}”.`}
          icon={Search}
          title="Nenhum resultado"
        />
      ) : search.page !== null ? (
        <Stack gap="8">
          {search.page.hasPendingWrites ? (
            <Badge alignSelf="flex-start" colorPalette="orange" variant="subtle">
              Alguns dados ainda estão sincronizando
            </Badge>
          ) : null}
          {search.page.lists.results.length > 0 || search.page.lists.nextCursor !== null ? (
            <SearchResultSection
              hasMore={search.page.lists.nextCursor !== null}
              loadingMore={search.loadingSection === 'lists'}
              onLoadMore={search.loadMore}
              resultCount={search.page.lists.results.length}
              section="lists"
              title="Listas"
            >
              {search.page.lists.results.map((result) => (
                <ListSearchResultRow key={result.id} result={result} />
              ))}
            </SearchResultSection>
          ) : null}
          {search.page.catalog.results.length > 0 || search.page.catalog.nextCursor !== null ? (
            <SearchResultSection
              hasMore={search.page.catalog.nextCursor !== null}
              loadingMore={search.loadingSection === 'catalog'}
              onLoadMore={search.loadMore}
              resultCount={search.page.catalog.results.length}
              section="catalog"
              title="Catálogo"
            >
              {search.page.catalog.results.map((result) => (
                <CatalogSearchResultRow key={`${result.source}:${result.id}`} result={result} />
              ))}
            </SearchResultSection>
          ) : null}
          {search.page.history.results.length > 0 || search.page.history.nextCursor !== null ? (
            <SearchResultSection
              hasMore={search.page.history.nextCursor !== null}
              loadingMore={search.loadingSection === 'history'}
              onLoadMore={search.loadMore}
              resultCount={search.page.history.results.length}
              section="history"
              title="Histórico"
            >
              {search.page.history.results.map((result) => (
                <HistorySearchResultRow key={`${result.listId}:${result.id}`} result={result} />
              ))}
            </SearchResultSection>
          ) : null}
        </Stack>
      ) : null}

      {search.error !== null && search.page !== null ? (
        <Stack
          align={{ base: 'stretch', sm: 'flex-start' }}
          bg="app.dangerSubtle"
          borderRadius="control"
          gap="2"
          p="4"
          role="alert"
        >
          <Text color="red.fg" fontSize="sm">
            Não foi possível carregar mais resultados. Os resultados já exibidos foram mantidos.
          </Text>
          <Button alignSelf="flex-start" onClick={search.retry} size="sm" variant="outline">
            Atualizar todos os resultados
          </Button>
        </Stack>
      ) : null}
    </Stack>
  );
}
