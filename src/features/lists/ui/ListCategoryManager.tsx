import {
  Button,
  CloseButton,
  Dialog,
  Field,
  HStack,
  Input,
  NativeSelect,
  Portal,
  Stack,
  Text,
} from '@chakra-ui/react';
import { Archive, ArrowDown, ArrowUp, Check, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';

import type { Category } from '@/shared/types';
import { mapErrorToMessage } from '@/shared/utils';

import {
  createListCategory,
  removePersonalCategory,
  reorderListCategories,
  updateListCategory,
  type CategoryReferenceMigrationProgress,
} from '../application';
import { useListFeature } from './ListFeatureContext';
import { useListCategories } from './useListRepository';

export function ListCategoryManager() {
  const { actorUid, repository } = useListFeature();
  const categories = useListCategories();
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removalTarget, setRemovalTarget] = useState<Category | null>(null);
  const [replacementCategoryId, setReplacementCategoryId] = useState('');
  const [migrationProgress, setMigrationProgress] =
    useState<CategoryReferenceMigrationProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const orderedCategories = categories.value
    .filter((category) => category.deletedAt == null)
    .slice()
    .sort((left, right) => (left.sortOrder ?? 0) - (right.sortOrder ?? 0));
  const replacementOptions = orderedCategories.filter(
    (category) =>
      category.id !== removalTarget?.id && !category.archived && category.deletedAt == null,
  );

  const run = async (id: string, action: () => Promise<void>) => {
    setBusyId(id);
    setError(null);
    try {
      await action();
    } catch (cause: unknown) {
      setError(mapErrorToMessage(cause));
    } finally {
      setBusyId(null);
    }
  };

  const addCategory = async () => {
    await run('new', async () => {
      await createListCategory(repository, actorUid, newName);
      setNewName('');
    });
  };

  const moveCategory = async (index: number, direction: -1 | 1) => {
    const category = orderedCategories[index];
    const target = orderedCategories[index + direction];
    if (category === undefined || target === undefined) return;
    await run(category.id, async () => {
      const reordered = [...orderedCategories];
      reordered[index] = target;
      reordered[index + direction] = category;
      await reorderListCategories(
        repository,
        actorUid,
        reordered.map((entry) => entry.id),
      );
    });
  };

  const removeCategory = async () => {
    if (removalTarget === null) return;
    await run(removalTarget.id, async () => {
      setMigrationProgress(null);
      await removePersonalCategory(
        repository,
        actorUid,
        removalTarget.id,
        replacementCategoryId.length === 0 ? null : replacementCategoryId,
        setMigrationProgress,
      );
      setRemovalTarget(null);
      setReplacementCategoryId('');
      setMigrationProgress(null);
    });
  };

  return (
    <Stack gap="4">
      <Stack gap="1">
        <Text as="h2" fontSize="xl" fontWeight="semibold">
          Categorias de listas
        </Text>
        <Text color="app.muted" fontSize="sm">
          Categorias organizam suas listas, mas não alteram o comportamento do tipo.
        </Text>
      </Stack>

      <HStack align="stretch">
        <Input
          aria-label="Nome da nova categoria"
          onChange={(event) => setNewName(event.currentTarget.value)}
          placeholder="Ex.: Apartamento"
          value={newName}
        />
        <Button
          aria-label="Criar categoria"
          colorPalette="teal"
          disabled={newName.trim().length === 0}
          loading={busyId === 'new'}
          onClick={() => void addCategory()}
        >
          <Plus aria-hidden="true" />
          <Text as="span" display={{ base: 'none', sm: 'inline' }}>
            Criar
          </Text>
        </Button>
      </HStack>

      {error !== null ? (
        <Text color="app.danger" role="alert">
          {error}
        </Text>
      ) : null}

      <Stack gap="2">
        {orderedCategories.map((category, index) => (
          <HStack
            bg="app.surface"
            borderColor="app.border"
            borderRadius="control"
            borderWidth="1px"
            key={category.id}
            p="3"
          >
            {editingId === category.id ? (
              <Input
                aria-label={`Renomear ${category.name}`}
                autoFocus
                flex="1"
                onChange={(event) => setEditingName(event.currentTarget.value)}
                value={editingName}
              />
            ) : (
              <Stack flex="1" gap="0" minW="0">
                <Text fontWeight="medium" lineClamp="1">
                  {category.name}
                </Text>
                {category.archived ? (
                  <Text color="app.muted" fontSize="xs">
                    Arquivada
                  </Text>
                ) : null}
              </Stack>
            )}

            {editingId === category.id ? (
              <Button
                aria-label="Salvar nome da categoria"
                colorPalette="teal"
                loading={busyId === category.id}
                onClick={() =>
                  void run(category.id, async () => {
                    await updateListCategory(repository, actorUid, category.id, {
                      name: editingName,
                    });
                    setEditingId(null);
                  })
                }
                size="sm"
              >
                <Check aria-hidden="true" />
              </Button>
            ) : (
              <Button
                onClick={() => {
                  setEditingId(category.id);
                  setEditingName(category.name);
                }}
                size="sm"
                variant="ghost"
              >
                Renomear
              </Button>
            )}
            <Button
              aria-label={`Mover ${category.name} para cima`}
              disabled={index === 0 || busyId !== null}
              onClick={() => void moveCategory(index, -1)}
              size="sm"
              variant="ghost"
            >
              <ArrowUp aria-hidden="true" />
            </Button>
            <Button
              aria-label={`Mover ${category.name} para baixo`}
              disabled={index === orderedCategories.length - 1 || busyId !== null}
              onClick={() => void moveCategory(index, 1)}
              size="sm"
              variant="ghost"
            >
              <ArrowDown aria-hidden="true" />
            </Button>
            <Button
              aria-label={
                category.archived
                  ? `Restaurar categoria ${category.name}`
                  : `Arquivar categoria ${category.name}`
              }
              loading={busyId === category.id}
              onClick={() =>
                void run(category.id, () =>
                  updateListCategory(repository, actorUid, category.id, {
                    name: category.name,
                    archived: !category.archived,
                  }),
                )
              }
              size="sm"
              variant="ghost"
            >
              {category.archived ? (
                <RotateCcw aria-hidden="true" />
              ) : (
                <Archive aria-hidden="true" />
              )}
            </Button>
            <Button
              aria-label={`Remover categoria ${category.name}`}
              colorPalette="red"
              disabled={busyId !== null}
              onClick={() => {
                setRemovalTarget(category);
                setReplacementCategoryId('');
                setMigrationProgress(null);
              }}
              size="sm"
              variant="ghost"
            >
              <Trash2 aria-hidden="true" />
            </Button>
          </HStack>
        ))}
      </Stack>

      <Dialog.Root
        closeOnEscape={busyId === null}
        closeOnInteractOutside={busyId === null}
        lazyMount
        onOpenChange={({ open }) => {
          if (!open && busyId === null) {
            setRemovalTarget(null);
            setReplacementCategoryId('');
            setMigrationProgress(null);
          }
        }}
        open={removalTarget !== null}
        role="alertdialog"
        unmountOnExit
      >
        <Portal>
          <Dialog.Backdrop backdropFilter="blur(2px)" />
          <Dialog.Positioner p="4">
            <Dialog.Content bg="app.elevated" borderRadius="floating" maxW="md">
              <Dialog.Header pr="12">
                <Dialog.Title>Remover categoria?</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                <Stack gap="4">
                  <Dialog.Description asChild>
                    <Text color="app.muted">
                      Escolha o destino das referências de “{removalTarget?.name ?? ''}”. Nenhuma
                      lista ou item será excluído.
                    </Text>
                  </Dialog.Description>
                  <Field.Root>
                    <Field.Label>Destino das referências</Field.Label>
                    <NativeSelect.Root disabled={busyId !== null}>
                      <NativeSelect.Field
                        aria-label="Destino das referências"
                        onChange={(event) => setReplacementCategoryId(event.currentTarget.value)}
                        value={replacementCategoryId}
                      >
                        <option value="">Deixar sem categoria</option>
                        {replacementOptions.map((category) => (
                          <option key={category.id} value={category.id}>
                            Mover para {category.name}
                          </option>
                        ))}
                      </NativeSelect.Field>
                      <NativeSelect.Indicator />
                    </NativeSelect.Root>
                  </Field.Root>
                  {migrationProgress !== null ? (
                    <Text aria-live="polite" color="app.muted" fontSize="sm">
                      Atualizando referências ({migrationProgress.migratedReferences})…
                    </Text>
                  ) : null}
                </Stack>
              </Dialog.Body>
              <Dialog.Footer gap="3">
                <Button
                  disabled={busyId !== null}
                  onClick={() => setRemovalTarget(null)}
                  variant="outline"
                >
                  Cancelar
                </Button>
                <Button
                  colorPalette="red"
                  loading={busyId === removalTarget?.id}
                  loadingText="Atualizando…"
                  onClick={() => void removeCategory()}
                >
                  Remover categoria
                </Button>
              </Dialog.Footer>
              {busyId === null ? (
                <Dialog.CloseTrigger asChild>
                  <CloseButton aria-label="Fechar remoção de categoria" size="sm" />
                </Dialog.CloseTrigger>
              ) : null}
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </Stack>
  );
}
