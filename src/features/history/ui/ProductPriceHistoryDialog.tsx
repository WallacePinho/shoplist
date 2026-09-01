import {
  Badge,
  Button,
  CloseButton,
  Dialog,
  HStack,
  Portal,
  Separator,
  SimpleGrid,
  Stack,
  Text,
} from '@chakra-ui/react';

import { ErrorState, LoadingState } from '@/shared/components';
import type { PriceRecord } from '@/shared/types';
import { formatCurrency, formatDatePtBr } from '@/shared/utils';

import {
  buildProductPriceHistory,
  comparePriceRecordToPrevious,
  comparableUnitPriceCents,
} from '../domain';
import { usePriceHistory } from './useHistoryData';

export interface ProductPriceHistoryDialogProps {
  readonly productKey: string;
  readonly productName: string;
  readonly onClose: () => void;
}

function signedCurrency(cents: number): string {
  if (cents === 0) return formatCurrency(0);
  return `${cents > 0 ? '+' : '−'} ${formatCurrency(Math.abs(cents))}`;
}

function percentage(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
    signDisplay: 'always',
  }).format(value);
}

function PriceStatistic({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <Stack bg="app.surface" borderRadius="panel" gap="0" p="3">
      <Text color="app.muted" fontSize="xs">
        {label}
      </Text>
      <Text fontWeight="bold">{value}</Text>
    </Stack>
  );
}

function previousCompatibleRecord(
  records: readonly PriceRecord[],
  index: number,
): PriceRecord | undefined {
  const current = records[index];
  if (current === undefined) return undefined;
  return records
    .slice(index + 1)
    .find(
      (candidate) =>
        (candidate.unitSnapshot ?? null) === (current.unitSnapshot ?? null) &&
        comparableUnitPriceCents(candidate) !== null,
    );
}

function PriceTimelineRow({
  index,
  record,
  records,
}: {
  readonly index: number;
  readonly record: PriceRecord;
  readonly records: readonly PriceRecord[];
}) {
  const currentPrice = comparableUnitPriceCents(record);
  const previous = previousCompatibleRecord(records, index);
  const comparison = previous ? comparePriceRecordToPrevious(record, previous) : null;
  return (
    <Stack gap="1" py="3">
      <HStack align="start" justify="space-between">
        <Stack gap="0">
          <Text fontWeight="semibold">{formatDatePtBr(record.purchasedAt)}</Text>
          <Text color="app.muted" fontSize="sm">
            {record.storeNameSnapshot ?? 'Sem estabelecimento'} · {record.listNameSnapshot}
          </Text>
        </Stack>
        <Stack align="end" gap="0">
          <Text fontWeight="bold">
            {currentPrice === null ? 'Preço não informado' : formatCurrency(currentPrice)}
          </Text>
          {record.unitSnapshot && currentPrice !== null ? (
            <Text color="app.muted" fontSize="xs">
              por {record.unitSnapshot}
            </Text>
          ) : null}
        </Stack>
      </HStack>
      {comparison ? (
        <Text color={comparison.differenceCents > 0 ? 'orange.fg' : 'app.muted'} fontSize="xs">
          {comparison.differenceCents === 0
            ? 'Mesmo preço da compra anterior'
            : `${signedCurrency(comparison.differenceCents)} em relação à compra anterior`}
          {comparison.percentageDifference === null
            ? ''
            : ` (${percentage(comparison.percentageDifference)}%)`}
        </Text>
      ) : null}
      {record.priceKnown &&
      record.totalPriceCents !== null &&
      currentPrice !== null &&
      record.totalPriceCents !== currentPrice ? (
        <Text color="app.muted" fontSize="xs">
          Total desta linha: {formatCurrency(record.totalPriceCents)}
        </Text>
      ) : null}
    </Stack>
  );
}

export function ProductPriceHistoryDialog({
  onClose,
  productKey,
  productName,
}: ProductPriceHistoryDialogProps) {
  const state = usePriceHistory({ productKey });
  const history = buildProductPriceHistory(productKey, state.values);
  const statistics = history.statistics;
  return (
    <Dialog.Root
      lazyMount
      onOpenChange={({ open }) => {
        if (!open) onClose();
      }}
      open
      scrollBehavior="inside"
      size={{ base: 'full', md: 'lg' }}
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner p={{ base: '0', md: '4' }}>
          <Dialog.Content bg="app.elevated" borderRadius={{ base: '0', md: 'floating' }}>
            <Dialog.Header pr="12">
              <Stack gap="1">
                <Dialog.Title>{productName}</Dialog.Title>
                <Dialog.Description asChild>
                  <Text color="app.muted">Histórico de preços por compra</Text>
                </Dialog.Description>
              </Stack>
            </Dialog.Header>
            <Dialog.Body>
              <Stack gap="5">
                {statistics ? (
                  <Stack gap="3">
                    <SimpleGrid columns={{ base: 2, md: 3 }} gap="3">
                      <PriceStatistic
                        label="Último preço"
                        value={formatCurrency(statistics.latestPriceCents)}
                      />
                      <PriceStatistic
                        label="Menor preço"
                        value={formatCurrency(statistics.lowestPriceCents)}
                      />
                      <PriceStatistic
                        label="Maior preço"
                        value={formatCurrency(statistics.highestPriceCents)}
                      />
                      <PriceStatistic
                        label="Média"
                        value={formatCurrency(statistics.averagePriceCents)}
                      />
                      {statistics.previousPriceCents !== undefined ? (
                        <PriceStatistic
                          label="Preço anterior"
                          value={formatCurrency(statistics.previousPriceCents)}
                        />
                      ) : null}
                      {statistics.differenceFromPreviousCents !== undefined ? (
                        <PriceStatistic
                          label="Variação"
                          value={signedCurrency(statistics.differenceFromPreviousCents)}
                        />
                      ) : null}
                    </SimpleGrid>
                    {state.hasMore ? (
                      <Badge alignSelf="start" colorPalette="gray" variant="subtle">
                        Estatísticas dos registros carregados
                      </Badge>
                    ) : (
                      <Badge alignSelf="start" colorPalette="teal" variant="subtle">
                        Estatísticas do histórico completo
                      </Badge>
                    )}
                  </Stack>
                ) : null}

                {state.loading && state.values.length === 0 ? (
                  <LoadingState label="Carregando histórico de preços" rows={5} />
                ) : state.error !== null && state.values.length === 0 ? (
                  <ErrorState onRetry={state.retry} />
                ) : history.records.length === 0 ? (
                  <Text color="app.muted" py="6" textAlign="center">
                    Ainda não há preços registrados para este produto.
                  </Text>
                ) : (
                  <Stack gap="0">
                    {history.records.map((record, index) => (
                      <Stack gap="0" key={`${record.listId}:${record.id}`}>
                        {index > 0 ? <Separator /> : null}
                        <PriceTimelineRow index={index} record={record} records={history.records} />
                      </Stack>
                    ))}
                  </Stack>
                )}
                {state.error !== null && state.values.length > 0 ? (
                  <Text color="red.fg" fontSize="sm" role="alert">
                    Não foi possível carregar a próxima página.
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
              </Stack>
            </Dialog.Body>
            <Dialog.Footer>
              <Button onClick={onClose} variant="outline">
                Fechar
              </Button>
            </Dialog.Footer>
            <Dialog.CloseTrigger asChild>
              <CloseButton aria-label="Fechar histórico de preços" size="sm" />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
