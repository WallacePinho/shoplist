import {
  Box,
  Checkbox,
  Field,
  Flex,
  Input,
  NativeSelect,
  SimpleGrid,
  Stack,
  Text,
} from '@chakra-ui/react';
import { useEffect, useState } from 'react';

import type { PurchaseSession, Store } from '@/shared/types';
import { useOptionalSync } from '@/features/sync';
import { formatCurrency, formatQuantity, parseCurrency, parseQuantity } from '@/shared/utils';

import { savePurchaseItem } from '../application';
import type { ShoppingItemView, ShoppingListHost } from '../domain';
import { useShoppingFeature } from './ShoppingFeatureContext';
import { mapShoppingErrorToMessage } from './shoppingErrorMessage';
import { shoppingToaster } from './shoppingToaster';

export interface ShoppingPurchaseItemRowProps {
  readonly list: ShoppingListHost;
  readonly session: PurchaseSession;
  readonly view: ShoppingItemView;
  readonly stores: readonly Store[];
  readonly editable: boolean;
}

function currencyFieldValue(cents: number | null): string {
  return cents === null ? '' : (cents / 100).toFixed(2).replace('.', ',');
}

function effectiveOverrideStoreId(view: ShoppingItemView): string {
  // A session record with an explicit null means “use the session default”.
  // Nullish coalescing would incorrectly resurrect an override stored on the
  // planning item from an earlier interaction.
  return view.record === null
    ? (view.item.storeOverrideId ?? '')
    : (view.record.storeOverrideId ?? '');
}

export function ShoppingPurchaseItemRow({
  editable,
  list,
  session,
  stores,
  view,
}: ShoppingPurchaseItemRowProps) {
  const { actorUid, repository } = useShoppingFeature();
  const sync = useOptionalSync();
  const [quantity, setQuantity] = useState(formatQuantity(view.quantity));
  const [unitPrice, setUnitPrice] = useState(currencyFieldValue(view.paidUnitPriceCents));
  const [totalPrice, setTotalPrice] = useState(currencyFieldValue(view.paidTotalPriceCents));
  const [storeId, setStoreId] = useState(effectiveOverrideStoreId(view));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setQuantity(formatQuantity(view.quantity));
    setUnitPrice(currencyFieldValue(view.paidUnitPriceCents));
    setTotalPrice(currencyFieldValue(view.paidTotalPriceCents));
    setStoreId(effectiveOverrideStoreId(view));
  }, [view]);

  const preferredEditedPrice = (): 'unit' | 'total' =>
    unitPrice.trim().length > 0 ? 'unit' : 'total';

  const persist = async (input: {
    readonly purchased?: boolean;
    readonly editedPrice: 'unit' | 'total';
    readonly nextStoreId?: string;
  }) => {
    const parsedQuantity = parseQuantity(quantity);
    const parsedUnit = unitPrice.trim().length === 0 ? null : parseCurrency(unitPrice);
    const parsedTotal = totalPrice.trim().length === 0 ? null : parseCurrency(totalPrice);
    if (
      parsedQuantity === null ||
      parsedQuantity <= 0 ||
      (parsedUnit === null && unitPrice.trim().length > 0) ||
      (parsedTotal === null && totalPrice.trim().length > 0)
    ) {
      shoppingToaster.create({
        title: 'Confira quantidade e preços.',
        description: 'Use valores positivos e preços em reais, como 31,90.',
        type: 'error',
      });
      return;
    }
    const selectedStoreId = input.nextStoreId ?? storeId;
    const store = stores.find((candidate) => candidate.id === selectedStoreId) ?? null;
    setSaving(true);
    try {
      await savePurchaseItem(repository, {
        actorUid,
        listId: list.id,
        sessionId: session.id,
        role: list.currentUserRole,
        item: view.item,
        existingRecord: view.record,
        purchased: input.purchased ?? view.purchased,
        quantity: parsedQuantity,
        unitPriceCents: parsedUnit,
        totalPriceCents: parsedTotal,
        editedPrice: input.editedPrice,
        storeOverrideId: store?.id ?? null,
        storeOverrideNameSnapshot: store?.name ?? null,
      });
    } catch (error: unknown) {
      sync?.reportError(error);
      shoppingToaster.create({
        title: 'Não foi possível atualizar o item.',
        description: mapShoppingErrorToMessage(error),
        type: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box
      bg="app.surface"
      borderBottomColor="app.border"
      borderBottomWidth="1px"
      opacity={view.purchased ? 0.78 : 1}
      px={{ base: '2', md: '4' }}
      py="3"
    >
      <Flex align="start" gap="3">
        <Checkbox.Root
          aria-label={`${view.purchased ? 'Desmarcar' : 'Marcar'} ${view.item.name}`}
          checked={view.purchased}
          colorPalette="teal"
          disabled={!editable || saving}
          onCheckedChange={({ checked }) => {
            void persist({ purchased: checked === true, editedPrice: preferredEditedPrice() });
          }}
          size="lg"
        >
          <Checkbox.HiddenInput />
          <Checkbox.Control>
            <Checkbox.Indicator />
          </Checkbox.Control>
        </Checkbox.Root>
        <Stack flex="1" gap="3" minW="0">
          <Flex align="baseline" gap="2" justify="space-between">
            <Text
              fontWeight="semibold"
              lineClamp={2}
              textDecoration={view.purchased ? 'line-through' : 'none'}
            >
              {view.item.name}
            </Text>
            <Text fontWeight="bold" whiteSpace="nowrap">
              {view.paidTotalPriceCents === null ? '—' : formatCurrency(view.paidTotalPriceCents)}
            </Text>
          </Flex>
          <SimpleGrid columns={{ base: 3, md: 4 }} gap="2">
            <Field.Root>
              <Field.Label fontSize="xs">Quantidade</Field.Label>
              <Input
                aria-label={`Quantidade de ${view.item.name}`}
                disabled={!editable || saving}
                inputMode="decimal"
                onBlur={() =>
                  void persist({ editedPrice: unitPrice.length > 0 ? 'unit' : 'total' })
                }
                onChange={(event) => setQuantity(event.target.value)}
                size="sm"
                value={quantity}
              />
            </Field.Root>
            <Field.Root>
              <Field.Label fontSize="xs">Preço unitário</Field.Label>
              <Input
                aria-label={`Preço unitário de ${view.item.name}`}
                disabled={!editable || saving}
                inputMode="decimal"
                onBlur={() => void persist({ editedPrice: 'unit' })}
                onChange={(event) => setUnitPrice(event.target.value)}
                placeholder="R$ —"
                size="sm"
                value={unitPrice}
              />
            </Field.Root>
            <Field.Root>
              <Field.Label fontSize="xs">Preço total</Field.Label>
              <Input
                aria-label={`Preço total de ${view.item.name}`}
                disabled={!editable || saving}
                inputMode="decimal"
                onBlur={() => void persist({ editedPrice: 'total' })}
                onChange={(event) => setTotalPrice(event.target.value)}
                placeholder="R$ —"
                size="sm"
                value={totalPrice}
              />
            </Field.Root>
            <Field.Root gridColumn={{ base: '1 / -1', md: 'auto' }}>
              <Field.Label fontSize="xs">Estabelecimento</Field.Label>
              <NativeSelect.Root disabled={!editable || saving} size="sm">
                <NativeSelect.Field
                  aria-label={`Estabelecimento de ${view.item.name}`}
                  onChange={(event) => {
                    setStoreId(event.target.value);
                    void persist({
                      editedPrice: preferredEditedPrice(),
                      nextStoreId: event.target.value,
                    });
                  }}
                  value={storeId}
                >
                  <option value="">Usar estabelecimento da sessão</option>
                  {stores
                    .filter((store) => !store.archived && store.deletedAt == null)
                    .map((store) => (
                      <option key={store.id} value={store.id}>
                        {store.name}
                      </option>
                    ))}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
            </Field.Root>
          </SimpleGrid>
          <Text color="app.muted" fontSize="xs">
            {view.item.unit?.abbreviation ?? 'un.'}
            {view.item.categoryNameSnapshot ? ` · ${view.item.categoryNameSnapshot}` : ''}
            {storeId.length === 0 && session.defaultStoreNameSnapshot
              ? ` · ${session.defaultStoreNameSnapshot}`
              : ''}
          </Text>
        </Stack>
      </Flex>
    </Box>
  );
}
