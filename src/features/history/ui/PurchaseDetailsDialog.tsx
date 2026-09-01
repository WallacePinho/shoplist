import {
  Badge,
  Button,
  CloseButton,
  Dialog,
  HStack,
  Portal,
  Separator,
  Stack,
  Text,
} from '@chakra-ui/react';

import { ErrorState, LoadingState } from '@/shared/components';
import type { PriceRecord, PurchaseHistoryRecord } from '@/shared/types';
import { formatCurrency, formatDatePtBr, formatQuantity } from '@/shared/utils';

import { usePurchaseHistoryItems } from './useHistoryData';

export interface PurchaseDetailsDialogProps {
  readonly purchase: PurchaseHistoryRecord;
  readonly onClose: () => void;
}

function itemDescription(record: PriceRecord): string {
  const values: string[] = [];
  if (record.quantity !== null && record.quantity !== undefined) {
    values.push(
      `${formatQuantity(record.quantity)}${record.unitSnapshot ? ` ${record.unitSnapshot}` : ''}`,
    );
  }
  if (record.categoryNameSnapshot) values.push(record.categoryNameSnapshot);
  return values.join(' · ');
}

function PurchasedItemRow({ record }: { readonly record: PriceRecord }) {
  const description = itemDescription(record);
  return (
    <Stack gap="1" py="3">
      <HStack align="start" justify="space-between">
        <Stack gap="0">
          <Text fontWeight="semibold">{record.itemNameSnapshot}</Text>
          {description ? (
            <Text color="app.muted" fontSize="sm">
              {description}
            </Text>
          ) : null}
        </Stack>
        <Text fontWeight="bold" whiteSpace="nowrap">
          {record.priceKnown && record.totalPriceCents !== null
            ? formatCurrency(record.totalPriceCents)
            : 'Preço não informado'}
        </Text>
      </HStack>
      {record.storeNameSnapshot ? (
        <Text color="app.muted" fontSize="xs">
          Comprado em {record.storeNameSnapshot}
        </Text>
      ) : null}
      {record.unitPriceCents !== null && record.unitPriceCents !== undefined ? (
        <Text color="app.muted" fontSize="xs">
          Preço unitário: {formatCurrency(record.unitPriceCents)}
        </Text>
      ) : null}
    </Stack>
  );
}

export function PurchaseDetailsDialog({ onClose, purchase }: PurchaseDetailsDialogProps) {
  const items = usePurchaseHistoryItems(purchase.listId, purchase.purchaseSessionId);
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
                <Dialog.Title>{purchase.listNameSnapshot}</Dialog.Title>
                <Dialog.Description asChild>
                  <Text color="app.muted">
                    {formatDatePtBr(purchase.purchasedAt)}
                    {purchase.defaultStoreNameSnapshot
                      ? ` · ${purchase.defaultStoreNameSnapshot}`
                      : ' · Sem estabelecimento'}
                  </Text>
                </Dialog.Description>
              </Stack>
            </Dialog.Header>
            <Dialog.Body>
              <Stack gap="5">
                <HStack align="stretch" flexWrap="wrap" gap="3">
                  <Stack bg="app.surface" borderRadius="panel" flex="1" gap="0" minW="8rem" p="3">
                    <Text color="app.muted" fontSize="xs">
                      Pago
                    </Text>
                    <Text fontWeight="bold">{formatCurrency(purchase.paidTotalCents)}</Text>
                  </Stack>
                  <Stack bg="app.surface" borderRadius="panel" flex="1" gap="0" minW="8rem" p="3">
                    <Text color="app.muted" fontSize="xs">
                      Itens comprados
                    </Text>
                    <Text fontWeight="bold">{purchase.purchasedItemCount}</Text>
                  </Stack>
                  {purchase.estimatedTotalCents !== null &&
                  purchase.estimatedTotalCents !== undefined ? (
                    <Stack bg="app.surface" borderRadius="panel" flex="1" gap="0" minW="8rem" p="3">
                      <Text color="app.muted" fontSize="xs">
                        Estimativa
                      </Text>
                      <Text fontWeight="bold">
                        ~ {formatCurrency(purchase.estimatedTotalCents)}
                      </Text>
                    </Stack>
                  ) : null}
                </HStack>

                {purchase.pendingItemCount > 0 ? (
                  <Badge alignSelf="start" colorPalette="orange" variant="subtle">
                    {purchase.pendingItemCount}{' '}
                    {purchase.pendingItemCount === 1
                      ? 'item ficou pendente'
                      : 'itens ficaram pendentes'}
                  </Badge>
                ) : null}

                <Stack gap="0">
                  <Text fontSize="sm" fontWeight="bold">
                    Itens desta compra
                  </Text>
                  {items.loading && items.values.length === 0 ? (
                    <LoadingState label="Carregando itens comprados" rows={5} />
                  ) : items.error !== null && items.values.length === 0 ? (
                    <ErrorState onRetry={items.retry} />
                  ) : items.values.length === 0 ? (
                    <Text color="app.muted" py="6" textAlign="center">
                      Nenhum item comprado foi registrado nesta sessão.
                    </Text>
                  ) : (
                    items.values.map((record, index) => (
                      <Stack gap="0" key={`${record.listId}:${record.id}`}>
                        {index > 0 ? <Separator /> : null}
                        <PurchasedItemRow record={record} />
                      </Stack>
                    ))
                  )}
                  {items.error !== null && items.values.length > 0 ? (
                    <Text color="red.fg" fontSize="sm" role="alert">
                      Não foi possível carregar a próxima página.
                    </Text>
                  ) : null}
                  {items.hasMore ? (
                    <Button
                      alignSelf="center"
                      loading={items.loadingMore}
                      loadingText="Carregando..."
                      onClick={() => void items.loadMore()}
                      variant="outline"
                    >
                      Carregar mais itens
                    </Button>
                  ) : null}
                </Stack>
              </Stack>
            </Dialog.Body>
            <Dialog.Footer>
              <Button onClick={onClose} variant="outline">
                Fechar
              </Button>
            </Dialog.Footer>
            <Dialog.CloseTrigger asChild>
              <CloseButton aria-label="Fechar detalhes da compra" size="sm" />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
