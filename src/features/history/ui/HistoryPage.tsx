import { Badge, Button, Flex, HStack, Input, SimpleGrid, Stack, Text } from '@chakra-ui/react';
import { History, Search, ShoppingBag, TrendingUp } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { EmptyState, ErrorState, LoadingState, PageHeader } from '@/shared/components';
import type { PriceRecord, PurchaseHistoryRecord } from '@/shared/types';
import { formatCurrency, formatDatePtBr } from '@/shared/utils';

import {
  groupPriceRecordsByProduct,
  matchesPriceRecordSearch,
  type HistoryTab,
  type PriceProductSummary,
} from '../domain';
import { ProductPriceHistoryDialog } from './ProductPriceHistoryDialog';
import { PurchaseDetailsDialog } from './PurchaseDetailsDialog';
import { usePriceHistory, usePurchaseHistory } from './useHistoryData';

function SyncMetadata({
  fromCache,
  hasPendingWrites,
}: {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}) {
  return fromCache || hasPendingWrites ? (
    <HStack color="app.muted" fontSize="sm">
      <Badge colorPalette={hasPendingWrites ? 'orange' : 'gray'} variant="subtle">
        {hasPendingWrites ? 'Sincronizando registros...' : 'Dados em cache'}
      </Badge>
      <Text>
        {hasPendingWrites
          ? 'O histórico será confirmado quando a sincronização terminar.'
          : 'O histórico mais recente pode depender da conexão.'}
      </Text>
    </HStack>
  ) : null;
}

function PurchaseCard({
  onOpen,
  purchase,
}: {
  readonly purchase: PurchaseHistoryRecord;
  readonly onOpen: () => void;
}) {
  return (
    <Button
      alignItems="stretch"
      borderColor="app.border"
      borderRadius="panel"
      flexDirection="column"
      h="auto"
      justifyContent="start"
      onClick={onOpen}
      p="4"
      textAlign="start"
      variant="outline"
      whiteSpace="normal"
    >
      <HStack justify="space-between" width="full">
        <Text color="app.muted" fontSize="xs" textTransform="uppercase">
          {formatDatePtBr(purchase.purchasedAt)}
        </Text>
        <Text fontWeight="bold">{formatCurrency(purchase.paidTotalCents)}</Text>
      </HStack>
      <Text fontSize="lg" fontWeight="bold" mt="2">
        {purchase.listNameSnapshot}
      </Text>
      <Text color="app.muted" fontSize="sm">
        {purchase.defaultStoreNameSnapshot ?? 'Sem estabelecimento'}
      </Text>
      <Text color="app.muted" fontSize="sm" mt="2">
        {purchase.purchasedItemCount}{' '}
        {purchase.purchasedItemCount === 1 ? 'item comprado' : 'itens comprados'}
        {purchase.pendingItemCount > 0 ? ` · ${purchase.pendingItemCount} pendentes` : ''}
      </Text>
    </Button>
  );
}

function PurchasesPanel() {
  const state = usePurchaseHistory();
  const [selected, setSelected] = useState<PurchaseHistoryRecord | null>(null);
  return (
    <Stack gap="4">
      <SyncMetadata fromCache={state.fromCache} hasPendingWrites={state.hasPendingWrites} />
      {state.loading && state.values.length === 0 ? (
        <LoadingState label="Carregando compras" rows={5} />
      ) : state.error !== null && state.values.length === 0 ? (
        <ErrorState onRetry={state.retry} />
      ) : state.values.length === 0 ? (
        <EmptyState
          description="Quando uma sessão de compra for finalizada, seu snapshot aparecerá aqui."
          icon={ShoppingBag}
          title="Nenhuma compra finalizada"
        />
      ) : (
        <SimpleGrid columns={{ base: 1, lg: 2 }} gap="4">
          {state.values.map((purchase) => (
            <PurchaseCard
              key={`${purchase.listId}:${purchase.id}`}
              onOpen={() => setSelected(purchase)}
              purchase={purchase}
            />
          ))}
        </SimpleGrid>
      )}
      {state.error !== null && state.values.length > 0 ? (
        <Text color="red.fg" role="alert">
          Não foi possível carregar compras mais antigas.
        </Text>
      ) : null}
      {state.hasMore ? (
        <Button
          alignSelf="center"
          loading={state.loadingMore}
          loadingText="Carregando..."
          onClick={() => void state.loadMore()}
          variant="outline"
        >
          Carregar compras anteriores
        </Button>
      ) : null}
      {selected ? (
        <PurchaseDetailsDialog onClose={() => setSelected(null)} purchase={selected} />
      ) : null}
    </Stack>
  );
}

function useDebouncedText(value: string, delayMilliseconds: number): string {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timeout = window.setTimeout(() => setDebounced(value), delayMilliseconds);
    return () => window.clearTimeout(timeout);
  }, [delayMilliseconds, value]);
  return debounced;
}

function PriceSummaryCard({
  onOpen,
  summary,
}: {
  readonly summary: PriceProductSummary;
  readonly onOpen: () => void;
}) {
  return (
    <Button
      alignItems="stretch"
      borderColor="app.border"
      borderRadius="panel"
      flexDirection="column"
      h="auto"
      justifyContent="start"
      onClick={onOpen}
      p="4"
      textAlign="start"
      variant="outline"
      whiteSpace="normal"
    >
      <HStack align="start" justify="space-between" width="full">
        <Stack gap="0">
          <Text fontSize="lg" fontWeight="bold">
            {summary.itemNameSnapshot}
          </Text>
          <Text color="app.muted" fontSize="sm">
            {summary.latestStoreNameSnapshot ?? 'Sem estabelecimento'}
          </Text>
        </Stack>
        <Text fontWeight="bold" whiteSpace="nowrap">
          {summary.latestKnownPriceCents === null
            ? 'Sem preço'
            : formatCurrency(summary.latestKnownPriceCents)}
        </Text>
      </HStack>
      <HStack color="app.muted" fontSize="xs" justify="space-between" mt="3" width="full">
        <Text>Última compra em {formatDatePtBr(summary.latestPurchasedAt)}</Text>
        <Text>
          {summary.loadedRecordCount}{' '}
          {summary.loadedRecordCount === 1 ? 'registro carregado' : 'registros carregados'}
        </Text>
      </HStack>
    </Button>
  );
}

function PriceSearchResult({
  onOpen,
  record,
}: {
  readonly record: PriceRecord;
  readonly onOpen: () => void;
}) {
  return (
    <Button
      alignItems="stretch"
      borderColor="app.border"
      borderRadius="panel"
      flexDirection="column"
      h="auto"
      justifyContent="start"
      onClick={onOpen}
      p="4"
      textAlign="start"
      variant="outline"
      whiteSpace="normal"
    >
      <HStack justify="space-between" width="full">
        <Text fontWeight="bold">{record.itemNameSnapshot}</Text>
        <Text fontWeight="bold">
          {record.priceKnown && record.totalPriceCents !== null
            ? formatCurrency(record.totalPriceCents)
            : 'Preço não informado'}
        </Text>
      </HStack>
      <Text color="app.muted" fontSize="sm">
        {record.listNameSnapshot} · {formatDatePtBr(record.purchasedAt)}
      </Text>
      <Text color="app.muted" fontSize="xs">
        {record.storeNameSnapshot ?? 'Sem estabelecimento'}
      </Text>
    </Button>
  );
}

interface SelectedProduct {
  readonly productKey: string;
  readonly productName: string;
}

function PricesPanel({ initialSearch }: { readonly initialSearch: string }) {
  const [search, setSearch] = useState(initialSearch);
  const debouncedSearch = useDebouncedText(search, 250);
  const state = usePriceHistory({ searchTerm: debouncedSearch });
  const [selected, setSelected] = useState<SelectedProduct | null>(null);
  const searchResults = useMemo(
    () => state.values.filter((record) => matchesPriceRecordSearch(record, debouncedSearch)),
    [debouncedSearch, state.values],
  );
  const summaries = useMemo(() => groupPriceRecordsByProduct(state.values), [state.values]);
  const searching = debouncedSearch.trim().length > 0;
  const visibleCount = searching ? searchResults.length : summaries.length;

  return (
    <Stack gap="4">
      <HStack
        bg="app.surface"
        borderColor="app.border"
        borderRadius="panel"
        borderWidth="1px"
        gap="3"
        p="3"
      >
        <Search aria-hidden="true" color="currentColor" size={18} />
        <Input
          aria-label="Pesquisar no histórico de preços"
          border="0"
          maxLength={120}
          onChange={(event) => setSearch(event.currentTarget.value)}
          placeholder="Pesquisar item comprado"
          value={search}
        />
      </HStack>
      <SyncMetadata fromCache={state.fromCache} hasPendingWrites={state.hasPendingWrites} />
      {state.loading && state.values.length === 0 ? (
        <LoadingState label="Carregando preços" rows={5} />
      ) : state.error !== null && state.values.length === 0 ? (
        <ErrorState onRetry={state.retry} />
      ) : visibleCount === 0 ? (
        <EmptyState
          description={
            searching
              ? state.hasMore
                ? 'Nenhum resultado nesta página. Carregue registros anteriores ou tente outro termo.'
                : 'Tente outro nome ou um termo mais curto.'
              : 'Os preços pagos aparecerão depois que uma compra for finalizada.'
          }
          icon={TrendingUp}
          title={searching ? 'Nenhum preço encontrado' : 'Nenhum preço registrado'}
        />
      ) : searching ? (
        <SimpleGrid columns={{ base: 1, lg: 2 }} gap="4">
          {searchResults.map((record) => (
            <PriceSearchResult
              key={`${record.listId}:${record.id}`}
              onOpen={() =>
                setSelected({ productKey: record.productKey, productName: record.itemNameSnapshot })
              }
              record={record}
            />
          ))}
        </SimpleGrid>
      ) : (
        <SimpleGrid columns={{ base: 1, lg: 2 }} gap="4">
          {summaries.map((summary) => (
            <PriceSummaryCard
              key={summary.productKey}
              onOpen={() =>
                setSelected({
                  productKey: summary.productKey,
                  productName: summary.itemNameSnapshot,
                })
              }
              summary={summary}
            />
          ))}
        </SimpleGrid>
      )}
      {state.error !== null && state.values.length > 0 ? (
        <Text color="red.fg" role="alert">
          Não foi possível carregar preços mais antigos.
        </Text>
      ) : null}
      {state.hasMore ? (
        <Button
          alignSelf="center"
          loading={state.loadingMore}
          loadingText="Carregando..."
          onClick={() => void state.loadMore()}
          variant="outline"
        >
          Carregar preços anteriores
        </Button>
      ) : null}
      {selected ? (
        <ProductPriceHistoryDialog
          onClose={() => setSelected(null)}
          productKey={selected.productKey}
          productName={selected.productName}
        />
      ) : null}
    </Stack>
  );
}

export function HistoryPage() {
  const [searchParams] = useSearchParams();
  const routeQuery = (searchParams.get('query') ?? '').slice(0, 120);
  const [tab, setTab] = useState<HistoryTab>(routeQuery ? 'prices' : 'purchases');
  return (
    <Stack gap="6">
      <PageHeader
        description="Consulte compras finalizadas, snapshots imutáveis e a evolução dos preços."
        title="Histórico"
      />
      <Flex gap="2" overflowX="auto" pb="1">
        <Button
          aria-pressed={tab === 'purchases'}
          colorPalette="teal"
          onClick={() => setTab('purchases')}
          variant={tab === 'purchases' ? 'solid' : 'outline'}
        >
          <History aria-hidden="true" />
          Compras
        </Button>
        <Button
          aria-pressed={tab === 'prices'}
          colorPalette="teal"
          onClick={() => setTab('prices')}
          variant={tab === 'prices' ? 'solid' : 'outline'}
        >
          <TrendingUp aria-hidden="true" />
          Preços
        </Button>
      </Flex>
      {tab === 'purchases' ? <PurchasesPanel /> : <PricesPanel initialSearch={routeQuery} />}
    </Stack>
  );
}
