import {
  Badge,
  Button,
  CloseButton,
  Dialog,
  Field,
  Flex,
  HStack,
  Input,
  NativeSelect,
  Portal,
  Stack,
  Text,
} from '@chakra-ui/react';
import { Archive, ArrowDown, ArrowUp, Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import type { Category } from '@/shared/types';
import { mapErrorToMessage } from '@/shared/utils';

import {
  createPersonalItemCategory,
  removePersonalItemCategory,
  reorderPersonalItemCategories,
  updatePersonalItemCategory,
  type ItemCategoryMigrationProgress,
} from '../application';
import { useItemFeature } from './ItemFeatureContext';

export interface ItemCategoryManagerProps {
  /** Personal item categories only; global categories remain application-managed. */
  readonly categories: readonly Category[];
}

const migrationLabels = Object.freeze({
  personal_catalog: 'Atualizando seu catálogo',
  items: 'Atualizando itens de listas acessíveis',
  category: 'Concluindo remoção',
} satisfies Record<ItemCategoryMigrationProgress['phase'], string>);

export function ItemCategoryManager({ categories }: ItemCategoryManagerProps) {
  const { actorUid, referenceRepository } = useItemFeature();
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removalTarget, setRemovalTarget] = useState<Category | null>(null);
  const [replacementCategoryId, setReplacementCategoryId] = useState('');
  const [migrationProgress, setMigrationProgress] = useState<ItemCategoryMigrationProgress | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  const orderedCategories = useMemo(
    () =>
      categories
        .filter(
          (category) =>
            category.kind === 'item' &&
            category.source === 'personal' &&
            category.ownerUid === actorUid &&
            category.deletedAt == null,
        )
        .slice()
        .sort(
          (left, right) =>
            (left.sortOrder ?? Number.MAX_SAFE_INTEGER) -
              (right.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
            left.normalizedName.localeCompare(right.normalizedName, 'pt-BR'),
        ),
    [actorUid, categories],
  );
  const replacementOptions = orderedCategories.filter(
    (category) => category.id !== removalTarget?.id && !category.archived,
  );

  const run = async (id: string, action: () => Promise<void>): Promise<boolean> => {
    setBusyId(id);
    setError(null);
    try {
      await action();
      return true;
    } catch (cause: unknown) {
      setError(mapErrorToMessage(cause));
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const createCategory = async () => {
    const created = await run('new', async () => {
      await createPersonalItemCategory(referenceRepository, actorUid, newName);
    });
    if (created) setNewName('');
  };

  const moveCategory = async (index: number, direction: -1 | 1) => {
    const category = orderedCategories[index];
    const target = orderedCategories[index + direction];
    if (category === undefined || target === undefined) return;
    await run(category.id, async () => {
      const reordered = [...orderedCategories];
      reordered[index] = target;
      reordered[index + direction] = category;
      await reorderPersonalItemCategories(referenceRepository, actorUid, reordered);
    });
  };

  const removeCategory = async () => {
    if (removalTarget === null) return;
    const replacement =
      replacementCategoryId.length === 0
        ? null
        : (replacementOptions.find((category) => category.id === replacementCategoryId) ?? null);
    const removed = await run(removalTarget.id, async () => {
      setMigrationProgress(null);
      await removePersonalItemCategory(
        referenceRepository,
        actorUid,
        removalTarget,
        replacement,
        setMigrationProgress,
      );
    });
    if (removed) {
      setRemovalTarget(null);
      setReplacementCategoryId('');
      setMigrationProgress(null);
    }
  };

  return (
    <Stack gap="4">
      <Text color="app.muted" fontSize="sm">
        Categorias pessoais organizam o catálogo e os itens. Categorias globais continuam somente
        leitura.
      </Text>

      <Flex align="stretch" direction={{ base: 'column', sm: 'row' }} gap="2">
        <Input
          aria-label="Nome da nova categoria de item"
          onChange={(event) => setNewName(event.currentTarget.value)}
          placeholder="Ex.: Despensa"
          value={newName}
        />
        <Button
          colorPalette="teal"
          disabled={newName.trim().length === 0 || busyId !== null}
          loading={busyId === 'new'}
          onClick={() => void createCategory()}
        >
          <Plus aria-hidden="true" /> Criar categoria
        </Button>
      </Flex>

      {error !== null ? (
        <Text color="app.danger" role="alert">
          {error}
        </Text>
      ) : null}

      <Stack gap="2">
        {orderedCategories.map((category, index) => (
          <Flex
            align={{ base: 'stretch', md: 'center' }}
            borderColor="app.border"
            borderRadius="control"
            borderWidth="1px"
            direction={{ base: 'column', md: 'row' }}
            gap="2"
            key={category.id}
            p="3"
          >
            {editingId === category.id ? (
              <HStack flex="1">
                <Input
                  aria-label={`Renomear ${category.name}`}
                  autoFocus
                  onChange={(event) => setEditingName(event.currentTarget.value)}
                  value={editingName}
                />
                <Button
                  aria-label="Salvar nome da categoria de item"
                  colorPalette="teal"
                  disabled={editingName.trim().length === 0}
                  loading={busyId === category.id}
                  onClick={() =>
                    void run(category.id, () =>
                      updatePersonalItemCategory(referenceRepository, actorUid, category, {
                        name: editingName,
                      }),
                    ).then((saved) => {
                      if (saved) setEditingId(null);
                    })
                  }
                  size="sm"
                >
                  <Check aria-hidden="true" /> Salvar
                </Button>
              </HStack>
            ) : (
              <HStack flex="1" minW="0">
                <Text fontWeight="semibold" lineClamp="1">
                  {category.name}
                </Text>
                {category.archived ? <Badge>Arquivada</Badge> : null}
              </HStack>
            )}

            {editingId !== category.id ? (
              <Flex gap="1" justify={{ base: 'flex-end', md: 'initial' }} wrap="wrap">
                <Button
                  aria-label={`Renomear categoria ${category.name}`}
                  disabled={busyId !== null}
                  onClick={() => {
                    setEditingId(category.id);
                    setEditingName(category.name);
                  }}
                  size="sm"
                  variant="ghost"
                >
                  <Pencil aria-hidden="true" /> Renomear
                </Button>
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
                      ? `Desarquivar categoria ${category.name}`
                      : `Arquivar categoria ${category.name}`
                  }
                  disabled={busyId !== null}
                  loading={busyId === category.id}
                  onClick={() =>
                    void run(category.id, () =>
                      updatePersonalItemCategory(referenceRepository, actorUid, category, {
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
              </Flex>
            ) : null}
          </Flex>
        ))}
        {orderedCategories.length === 0 ? (
          <Text color="app.muted" py="4" textAlign="center">
            Nenhuma categoria pessoal de item criada.
          </Text>
        ) : null}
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
                <Dialog.Title>Remover categoria de item?</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                <Stack gap="4">
                  <Dialog.Description asChild>
                    <Text color="app.muted">
                      Escolha para onde mover as referências de “{removalTarget?.name ?? ''}”. Itens
                      e históricos nunca serão excluídos.
                    </Text>
                  </Dialog.Description>
                  <Field.Root>
                    <Field.Label>Destino dos itens</Field.Label>
                    <NativeSelect.Root disabled={busyId !== null}>
                      <NativeSelect.Field
                        aria-label="Destino dos itens da categoria"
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
                      {migrationLabels[migrationProgress.phase]} (
                      {migrationProgress.migratedReferences}
                      )…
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
