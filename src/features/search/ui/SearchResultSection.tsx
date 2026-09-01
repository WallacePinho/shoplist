import { Badge, Button, HStack, Link as ChakraLink, Stack, Text } from '@chakra-ui/react';
import type { ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';

import { getListTypeDefinition } from '@/features/lists/domain/listTypeDefinitions';
import type {
  CatalogSearchResult,
  HistorySearchResult,
  ListSearchResult,
  SearchSection,
} from '@/features/search/domain';
import { formatCurrency, formatDatePtBr } from '@/shared/utils';

const ROLE_LABELS = Object.freeze({
  owner: 'Proprietário',
  editor: 'Editor',
  viewer: 'Visualizador',
});
const STATUS_LABELS = Object.freeze({
  active: 'Ativa',
  completed: 'Concluída',
  archived: 'Arquivada',
});

interface SearchResultSectionProps {
  readonly section: SearchSection;
  readonly title: string;
  readonly resultCount: number;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly onLoadMore: (section: SearchSection) => void;
  readonly children: ReactNode;
}

export function SearchResultSection({
  children,
  hasMore,
  loadingMore,
  onLoadMore,
  resultCount,
  section,
  title,
}: SearchResultSectionProps) {
  return (
    <Stack aria-labelledby={`search-${section}-title`} gap="3">
      <HStack justify="space-between">
        <Text
          as="h2"
          color="app.muted"
          fontSize="sm"
          fontWeight="bold"
          id={`search-${section}-title`}
          letterSpacing="0.06em"
          textTransform="uppercase"
        >
          {title}
        </Text>
        <Badge aria-label={`${resultCount} resultados em ${title.toLocaleLowerCase('pt-BR')}`}>
          {resultCount}
        </Badge>
      </HStack>
      <Stack
        bg="app.surface"
        borderColor="app.border"
        borderRadius="panel"
        borderWidth="1px"
        gap="0"
        overflow="hidden"
      >
        {resultCount === 0 ? (
          <Text color="app.muted" fontSize="sm" px="4" py="5">
            Nenhum resultado nesta seção.
          </Text>
        ) : (
          children
        )}
      </Stack>
      {hasMore ? (
        <Button
          alignSelf={{ base: 'stretch', sm: 'flex-start' }}
          loading={loadingMore}
          loadingText="Carregando"
          onClick={() => onLoadMore(section)}
          size="sm"
          variant="outline"
        >
          Carregar mais em {title.toLocaleLowerCase('pt-BR')}
        </Button>
      ) : null}
    </Stack>
  );
}

function ResultLink({ children, label, to }: { children: ReactNode; label: string; to: string }) {
  return (
    <ChakraLink
      asChild
      color="app.text"
      display="block"
      px={{ base: '4', md: '5' }}
      py="4"
      textDecoration="none"
      _focusVisible={{
        bg: 'app.accentSubtle',
        outline: '2px solid',
        outlineColor: 'app.focusRing',
      }}
      _hover={{ bg: 'app.surfaceRaised', textDecoration: 'none' }}
    >
      <RouterLink aria-label={label} to={to}>
        {children}
      </RouterLink>
    </ChakraLink>
  );
}

export function ListSearchResultRow({ result }: { readonly result: ListSearchResult }) {
  const listType = getListTypeDefinition(result.listType);
  return (
    <ResultLink label={`Abrir lista ${result.name}`} to={`/app/lists/${result.id}`}>
      <Stack gap="1">
        <HStack justify="space-between" wrap="wrap">
          <Text fontWeight="semibold">{result.name}</Text>
          <HStack gap="1.5">
            {result.status !== 'active' ? <Badge>{STATUS_LABELS[result.status]}</Badge> : null}
            <Badge variant="subtle">{ROLE_LABELS[result.currentUserRole]}</Badge>
          </HStack>
        </HStack>
        <Text color="app.muted" fontSize="sm">
          {listType.shortLabel}
          {result.categoryNameSnapshot ? ` · ${result.categoryNameSnapshot}` : ''}
        </Text>
        {result.description ? (
          <Text color="app.muted" fontSize="sm" lineClamp="1">
            {result.description}
          </Text>
        ) : null}
      </Stack>
    </ResultLink>
  );
}

export function CatalogSearchResultRow({ result }: { readonly result: CatalogSearchResult }) {
  const target = `/app/catalog?query=${encodeURIComponent(result.name)}`;
  return (
    <ResultLink label={`Abrir ${result.name} no catálogo`} to={target}>
      <HStack align="flex-start" justify="space-between" wrap="wrap">
        <Stack gap="1">
          <Text fontWeight="semibold">{result.name}</Text>
          <Text color="app.muted" fontSize="sm">
            {result.defaultUnitLabel ?? 'Sem unidade padrão'}
          </Text>
        </Stack>
        <HStack gap="1.5">
          {result.favorite ? <Badge colorPalette="orange">Favorito</Badge> : null}
          <Badge colorPalette={result.source === 'personal' ? 'teal' : 'gray'} variant="subtle">
            {result.source === 'personal' ? 'Meu catálogo' : 'Catálogo global'}
          </Badge>
        </HStack>
      </HStack>
    </ResultLink>
  );
}

export function HistorySearchResultRow({ result }: { readonly result: HistorySearchResult }) {
  const target = `/app/history?query=${encodeURIComponent(result.itemNameSnapshot)}`;
  const displayedPrice = result.unitPriceCents ?? result.totalPriceCents;
  return (
    <ResultLink label={`Abrir histórico de ${result.itemNameSnapshot}`} to={target}>
      <HStack align="flex-start" justify="space-between" wrap="wrap">
        <Stack gap="1">
          <Text fontWeight="semibold">{result.itemNameSnapshot}</Text>
          <Text color="app.muted" fontSize="sm">
            {result.listNameSnapshot} · {formatDatePtBr(result.purchasedAt)}
          </Text>
          {result.storeNameSnapshot ? (
            <Text color="app.muted" fontSize="sm">
              {result.storeNameSnapshot}
            </Text>
          ) : null}
        </Stack>
        <Text fontWeight="semibold">
          {displayedPrice === null ? 'Preço não informado' : formatCurrency(displayedPrice)}
        </Text>
      </HStack>
    </ResultLink>
  );
}
