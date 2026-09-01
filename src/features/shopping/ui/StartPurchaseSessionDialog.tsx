import {
  Button,
  CloseButton,
  Dialog,
  Field,
  Input,
  NativeSelect,
  Portal,
  Stack,
  Text,
} from '@chakra-ui/react';
import { useState } from 'react';

import type { Store } from '@/shared/types';
import { useOptionalSync } from '@/features/sync';

import { startPurchaseSession } from '../application';
import type { ShoppingListHost } from '../domain';
import { useShoppingFeature } from './ShoppingFeatureContext';
import { mapShoppingErrorToMessage } from './shoppingErrorMessage';

export interface StartPurchaseSessionDialogProps {
  readonly list: ShoppingListHost;
  readonly stores: readonly Store[];
  readonly onClose: () => void;
  readonly onStarted: () => void;
}

export function StartPurchaseSessionDialog({
  list,
  onClose,
  onStarted,
  stores,
}: StartPurchaseSessionDialogProps) {
  const { actorDisplayName, actorUid, repository } = useShoppingFeature();
  const sync = useOptionalSync();
  const [storeId, setStoreId] = useState('');
  const [otherStoreName, setOtherStoreName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    const store = stores.find((candidate) => candidate.id === storeId) ?? null;
    const customStoreName = storeId === '__other__' ? otherStoreName.trim() : null;
    setError(null);
    setSubmitting(true);
    try {
      await startPurchaseSession(repository, {
        actorUid,
        actorDisplayName,
        listId: list.id,
        listName: list.name,
        role: list.currentUserRole,
        defaultStoreId: store?.id ?? null,
        defaultStoreNameSnapshot: store?.name ?? customStoreName,
      });
      onStarted();
    } catch (reason: unknown) {
      sync?.reportError(reason);
      setError(mapShoppingErrorToMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog.Root
      closeOnEscape={!submitting}
      closeOnInteractOutside={!submitting}
      onOpenChange={({ open }) => {
        if (!open) onClose();
      }}
      open
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner p="4">
          <Dialog.Content bg="app.elevated" borderRadius="floating" maxW="md">
            <Dialog.Header>
              <Dialog.Title>Iniciar compra</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <Stack gap="4">
                <Text color="app.muted">Onde você está comprando?</Text>
                <Field.Root>
                  <Field.Label>Estabelecimento padrão</Field.Label>
                  <NativeSelect.Root>
                    <NativeSelect.Field
                      aria-label="Estabelecimento padrão"
                      onChange={(event) => setStoreId(event.target.value)}
                      value={storeId}
                    >
                      <option value="">Sem estabelecimento</option>
                      <option value="__other__">Outro estabelecimento</option>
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
                  <Field.HelperText>
                    Cada item poderá usar outro estabelecimento, se necessário.
                  </Field.HelperText>
                </Field.Root>
                {storeId === '__other__' ? (
                  <Field.Root required>
                    <Field.Label>Nome do estabelecimento</Field.Label>
                    <Input
                      autoFocus
                      maxLength={120}
                      onChange={(event) => setOtherStoreName(event.target.value)}
                      placeholder="Ex.: Mercado da esquina"
                      value={otherStoreName}
                    />
                  </Field.Root>
                ) : null}
                {error ? (
                  <Text color="red.fg" role="alert">
                    {error}
                  </Text>
                ) : null}
              </Stack>
            </Dialog.Body>
            <Dialog.Footer gap="3">
              <Button disabled={submitting} onClick={onClose} variant="outline">
                Cancelar
              </Button>
              <Button
                disabled={storeId === '__other__' && otherStoreName.trim().length === 0}
                loading={submitting}
                loadingText="Iniciando..."
                onClick={() => void submit()}
              >
                Iniciar compra
              </Button>
            </Dialog.Footer>
            {!submitting ? (
              <Dialog.CloseTrigger asChild>
                <CloseButton aria-label="Fechar" size="sm" />
              </Dialog.CloseTrigger>
            ) : null}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
