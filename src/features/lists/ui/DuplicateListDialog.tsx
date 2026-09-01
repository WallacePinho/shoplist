import {
  Button,
  Checkbox,
  CloseButton,
  Dialog,
  Field,
  HStack,
  Input,
  Portal,
  Stack,
  Text,
} from '@chakra-ui/react';
import { Copy, Repeat2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { mapErrorToMessage } from '@/shared/utils';

import { duplicateList, type DuplicationSource } from '../application';
import {
  createDuplicationOperationId,
  createInitialDuplicateSelection,
  selectDuplicateItemIds,
  suggestDuplicatedListName,
  type ListSummary,
} from '../domain';
import { useListFeature } from './ListFeatureContext';

export interface DuplicateListDialogProps {
  readonly list: ListSummary;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onCreated: (listId: string) => void;
}

export function DuplicateListDialog({ list, onClose, onCreated, open }: DuplicateListDialogProps) {
  const { actorUid, repository } = useListFeature();
  const [source, setSource] = useState<DuplicationSource | null>(null);
  const [newName, setNewName] = useState(() => suggestDuplicatedListName(list.name));
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const [copyMembers, setCopyMembers] = useState(false);
  const [operationId, setOperationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);
    setOperationId(null);
    setNewName(suggestDuplicatedListName(list.name));
    setCopyMembers(false);
    void repository
      .loadDuplicationSource(list.id, actorUid)
      .then((loaded) => {
        if (!active) return;
        setSource(loaded);
        setSelectedIds(createInitialDuplicateSelection(loaded.items));
      })
      .catch((cause: unknown) => {
        if (active) setError(mapErrorToMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [actorUid, list.id, list.name, open, repository]);

  const selected = useMemo(() => new Set(selectedIds), [selectedIds]);
  const activeItems = source?.items.filter((item) => item.deletedAt == null) ?? [];

  const choose = (mode: 'all' | 'recurring' | 'none') => {
    if (source === null) return;
    setOperationId(null);
    setSelectedIds(selectDuplicateItemIds(source.items, mode));
  };

  const toggleItem = (itemId: string, checked: boolean) => {
    setOperationId(null);
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(itemId);
      else next.delete(itemId);
      return [...next];
    });
  };

  const submit = async () => {
    setSubmitting(true);
    setError(null);
    const currentOperationId = operationId ?? createDuplicationOperationId();
    setOperationId(currentOperationId);
    try {
      const created = await duplicateList(repository, {
        actorUid,
        operationId: currentOperationId,
        sourceListId: list.id,
        newName,
        selectedItemIds: selectedIds,
        copyMembers,
      });
      onCreated(created.id);
    } catch (cause: unknown) {
      setError(mapErrorToMessage(cause));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog.Root
      closeOnEscape={!submitting}
      closeOnInteractOutside={!submitting}
      lazyMount
      onOpenChange={({ open: nextOpen }) => {
        if (!nextOpen && open) onClose();
      }}
      open={open}
      scrollBehavior="inside"
      size={{ base: 'full', sm: 'lg' }}
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content
            bg="app.elevated"
            borderRadius={{ base: 'none', sm: 'floating' }}
            maxH={{ base: '100dvh', sm: '85dvh' }}
          >
            <Dialog.Header pr="12">
              <Dialog.Title>Duplicar lista</Dialog.Title>
              <Dialog.Description color="app.muted">
                Escolha exatamente o que deve entrar na nova lista.
              </Dialog.Description>
            </Dialog.Header>
            <Dialog.Body>
              <Stack gap="5">
                <Field.Root required>
                  <Field.Label>
                    Nome da nova lista <Field.RequiredIndicator />
                  </Field.Label>
                  <Input
                    autoFocus
                    onChange={(event) => {
                      setOperationId(null);
                      setNewName(event.currentTarget.value);
                    }}
                    value={newName}
                  />
                </Field.Root>

                <Stack gap="3">
                  <HStack justify="space-between" wrap="wrap">
                    <Text fontWeight="semibold">Itens ({selected.size} selecionados)</Text>
                    <HStack gap="1" wrap="wrap">
                      <Button onClick={() => choose('all')} size="xs" variant="ghost">
                        Todos
                      </Button>
                      <Button onClick={() => choose('recurring')} size="xs" variant="ghost">
                        <Repeat2 aria-hidden="true" /> Recorrentes
                      </Button>
                      <Button onClick={() => choose('none')} size="xs" variant="ghost">
                        Limpar
                      </Button>
                    </HStack>
                  </HStack>

                  {loading ? <Text color="app.muted">Carregando itens…</Text> : null}
                  {!loading && activeItems.length === 0 ? (
                    <Text color="app.muted">A lista não possui itens para copiar.</Text>
                  ) : null}
                  <Stack
                    borderColor="app.border"
                    borderRadius="control"
                    borderWidth={activeItems.length > 0 ? '1px' : '0'}
                    gap="0"
                    maxH="18rem"
                    overflowY="auto"
                  >
                    {activeItems.map((item, index) => (
                      <Checkbox.Root
                        borderBottomColor="app.border"
                        borderBottomWidth={index === activeItems.length - 1 ? '0' : '1px'}
                        checked={selected.has(item.id)}
                        key={item.id}
                        onCheckedChange={({ checked }) => toggleItem(item.id, checked === true)}
                        px="3"
                        py="3"
                      >
                        <Checkbox.HiddenInput />
                        <Checkbox.Control>
                          <Checkbox.Indicator />
                        </Checkbox.Control>
                        <Checkbox.Label flex="1">
                          <HStack justify="space-between" width="full">
                            <Text>{item.name}</Text>
                            {item.recurring != null ? (
                              <Text color="app.muted" fontSize="xs">
                                Recorrente
                              </Text>
                            ) : null}
                          </HStack>
                        </Checkbox.Label>
                      </Checkbox.Root>
                    ))}
                  </Stack>
                </Stack>

                {source !== null && source.members.length > 1 ? (
                  <Checkbox.Root
                    checked={copyMembers}
                    onCheckedChange={({ checked }) => {
                      setOperationId(null);
                      setCopyMembers(checked === true);
                    }}
                  >
                    <Checkbox.HiddenInput />
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <Checkbox.Label>
                      <Stack gap="0">
                        <Text>Compartilhar com as mesmas pessoas</Text>
                        <Text color="app.muted" fontSize="xs">
                          Desativado por padrão. Você continuará como owner.
                        </Text>
                      </Stack>
                    </Checkbox.Label>
                  </Checkbox.Root>
                ) : null}

                <Text color="app.muted" fontSize="sm">
                  Itens copiados começam pendentes. Preços pagos, conclusão, sessão e histórico não
                  são copiados.
                </Text>
                {error !== null ? (
                  <Text color="app.danger" role="alert">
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
                colorPalette="teal"
                disabled={loading || newName.trim().length === 0}
                loading={submitting}
                onClick={() => void submit()}
              >
                <Copy aria-hidden="true" /> Criar cópia
              </Button>
            </Dialog.Footer>
            {!submitting ? (
              <Dialog.CloseTrigger asChild>
                <CloseButton aria-label="Fechar duplicação" size="sm" />
              </Dialog.CloseTrigger>
            ) : null}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
