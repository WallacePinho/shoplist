import { Badge, Button, Field, Flex, HStack, Input, Stack, Text, Textarea } from '@chakra-ui/react';
import { Archive, ArchiveRestore, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useState } from 'react';

import { ConfirmDialog, EmptyState, ErrorState, LoadingState } from '@/shared/components';
import { useOptionalSync, useSyncSource } from '@/features/sync';
import type { Store } from '@/shared/types';

import { createPersonalStore, updatePersonalStore } from '../application';
import { useShoppingFeature } from './ShoppingFeatureContext';
import { mapShoppingErrorToMessage } from './shoppingErrorMessage';
import { shoppingToaster } from './shoppingToaster';
import { useStores } from './useShoppingData';

interface StoreEditorState {
  readonly storeId: string | null;
  readonly name: string;
  readonly notes: string;
}

const emptyEditor: StoreEditorState = { storeId: null, name: '', notes: '' };

export function StoresManager() {
  const { actorUid, repository } = useShoppingFeature();
  const sync = useOptionalSync();
  const stores = useStores();
  const [editor, setEditor] = useState<StoreEditorState | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleteCandidate, setDeleteCandidate] = useState<Store | null>(null);
  const [purgeCandidate, setPurgeCandidate] = useState<Store | null>(null);
  const [purging, setPurging] = useState(false);

  useSyncSource(`shopping:stores:${actorUid}`, stores.value, !stores.loading);

  const save = async () => {
    if (editor === null) return;
    setSubmitting(true);
    try {
      if (editor.storeId === null) {
        await createPersonalStore(repository, {
          actorUid,
          name: editor.name,
          notes: editor.notes.length > 0 ? editor.notes : null,
        });
      } else {
        await updatePersonalStore(repository, {
          actorUid,
          storeId: editor.storeId,
          name: editor.name,
          notes: editor.notes.length > 0 ? editor.notes : null,
        });
      }
      setEditor(null);
      shoppingToaster.create({ title: 'Estabelecimento salvo.', type: 'success' });
    } catch (error: unknown) {
      sync?.reportError(error);
      shoppingToaster.create({
        title: 'Não foi possível salvar.',
        description: mapShoppingErrorToMessage(error),
        type: 'error',
        closable: true,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const setArchived = (store: Store, archived: boolean) => {
    void repository
      .setStoreArchived({ actorUid, storeId: store.id, archived })
      .then(() =>
        shoppingToaster.create({
          title: archived ? 'Estabelecimento arquivado.' : 'Estabelecimento reativado.',
          type: 'success',
        }),
      )
      .catch((error: unknown) => {
        sync?.reportError(error);
        shoppingToaster.create({
          title: 'Não foi possível alterar o estabelecimento.',
          description: mapShoppingErrorToMessage(error),
          type: 'error',
        });
      });
  };

  const remove = (store: Store) => {
    setDeleteCandidate(null);
    void repository
      .softDeleteStore({ actorUid, storeId: store.id })
      .then(() =>
        shoppingToaster.create({
          title: 'Estabelecimento removido.',
          type: 'success',
          closable: true,
          action: {
            label: 'Desfazer',
            onClick: () => {
              void repository
                .restoreStore({ actorUid, storeId: store.id })
                .catch((error: unknown) => {
                  sync?.reportError(error);
                  shoppingToaster.create({
                    title: 'Não foi possível restaurar.',
                    description: mapShoppingErrorToMessage(error),
                    type: 'error',
                  });
                });
            },
          },
        }),
      )
      .catch((error: unknown) => {
        sync?.reportError(error);
        shoppingToaster.create({
          title: 'Não foi possível remover.',
          description: mapShoppingErrorToMessage(error),
          type: 'error',
        });
      });
  };

  const restore = (store: Store) => {
    void repository
      .restoreStore({ actorUid, storeId: store.id })
      .then(() => shoppingToaster.create({ title: 'Estabelecimento restaurado.', type: 'success' }))
      .catch((error: unknown) => {
        sync?.reportError(error);
        shoppingToaster.create({
          title: 'Não foi possível restaurar.',
          description: mapShoppingErrorToMessage(error),
          type: 'error',
        });
      });
  };

  const purge = async () => {
    if (purgeCandidate === null) return;
    setPurging(true);
    try {
      await repository.purgeStore({ actorUid, storeId: purgeCandidate.id });
      setPurgeCandidate(null);
      shoppingToaster.create({
        title: 'Estabelecimento excluído permanentemente.',
        type: 'success',
      });
    } catch (error: unknown) {
      sync?.reportError(error);
      shoppingToaster.create({
        title: 'Não foi possível excluir permanentemente.',
        description: mapShoppingErrorToMessage(error),
        type: 'error',
      });
    } finally {
      setPurging(false);
    }
  };

  const availableStores = stores.value.stores.filter((store) => store.deletedAt == null);
  const removedStores = stores.value.stores.filter((store) => store.deletedAt != null);

  if (stores.loading && stores.value.stores.length === 0) {
    return <LoadingState label="Carregando estabelecimentos" rows={4} />;
  }
  if (stores.error !== null) {
    return (
      <ErrorState
        description="Não foi possível carregar seus estabelecimentos."
        onRetry={stores.retry}
      />
    );
  }

  return (
    <Stack gap="5">
      <Flex align="center" gap="3" justify="space-between">
        <Stack gap="0">
          <Text fontSize="xl" fontWeight="bold">
            Estabelecimentos
          </Text>
          <Text color="app.muted" fontSize="sm">
            Seus estabelecimentos são privados; listas compartilhadas guardam apenas o nome usado.
          </Text>
        </Stack>
        <Button onClick={() => setEditor(emptyEditor)} size="sm">
          <Plus /> Novo
        </Button>
      </Flex>

      {editor ? (
        <Stack
          as="form"
          bg="app.surface"
          borderColor="app.border"
          borderRadius="panel"
          borderWidth="1px"
          gap="3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          p="4"
        >
          <Field.Root required>
            <Field.Label>Nome</Field.Label>
            <Input
              autoFocus
              maxLength={120}
              onChange={(event) => setEditor({ ...editor, name: event.target.value })}
              value={editor.name}
            />
          </Field.Root>
          <Field.Root>
            <Field.Label>Observações</Field.Label>
            <Textarea
              maxLength={4_000}
              onChange={(event) => setEditor({ ...editor, notes: event.target.value })}
              value={editor.notes}
            />
          </Field.Root>
          <HStack justify="end">
            <Button disabled={submitting} onClick={() => setEditor(null)} variant="ghost">
              <X /> Cancelar
            </Button>
            <Button disabled={editor.name.trim().length === 0} loading={submitting} type="submit">
              Salvar
            </Button>
          </HStack>
        </Stack>
      ) : null}

      {availableStores.length === 0 ? (
        <EmptyState
          action={<Button onClick={() => setEditor(emptyEditor)}>Cadastrar estabelecimento</Button>}
          description="Cadastre mercados e lojas para selecioná-los rapidamente durante uma compra."
          title="Nenhum estabelecimento cadastrado"
        />
      ) : (
        <Stack gap="2">
          {availableStores.map((store) => (
            <Flex
              align={{ base: 'stretch', sm: 'center' }}
              bg="app.surface"
              borderColor="app.border"
              borderRadius="panel"
              borderWidth="1px"
              direction={{ base: 'column', sm: 'row' }}
              gap="3"
              justify="space-between"
              key={store.id}
              opacity={store.archived ? 0.7 : 1}
              p="4"
            >
              <Stack gap="1">
                <HStack>
                  <Text fontWeight="semibold">{store.name}</Text>
                  {store.archived ? <Badge>Arquivado</Badge> : null}
                </HStack>
                {store.notes ? (
                  <Text color="app.muted" fontSize="sm">
                    {store.notes}
                  </Text>
                ) : null}
              </Stack>
              <HStack flexWrap="wrap">
                <Button
                  aria-label={`Editar ${store.name}`}
                  onClick={() =>
                    setEditor({
                      storeId: store.id,
                      name: store.name,
                      notes: store.notes ?? '',
                    })
                  }
                  size="sm"
                  variant="ghost"
                >
                  <Pencil /> Editar
                </Button>
                <Button
                  onClick={() => setArchived(store, !store.archived)}
                  size="sm"
                  variant="ghost"
                >
                  {store.archived ? <ArchiveRestore /> : <Archive />}
                  {store.archived ? 'Reativar' : 'Arquivar'}
                </Button>
                <Button
                  colorPalette="red"
                  onClick={() => setDeleteCandidate(store)}
                  size="sm"
                  variant="ghost"
                >
                  <Trash2 /> Remover
                </Button>
              </HStack>
            </Flex>
          ))}
        </Stack>
      )}

      {removedStores.length > 0 ? (
        <Stack gap="2">
          <Text color="app.muted" fontSize="sm" fontWeight="semibold">
            Removidos
          </Text>
          {removedStores.map((store) => (
            <Flex
              align={{ base: 'stretch', sm: 'center' }}
              borderColor="app.border"
              borderRadius="panel"
              borderWidth="1px"
              direction={{ base: 'column', sm: 'row' }}
              gap="3"
              justify="space-between"
              key={store.id}
              p="4"
            >
              <HStack>
                <Text fontWeight="semibold">{store.name}</Text>
                <Badge colorPalette="red">Removido</Badge>
              </HStack>
              <HStack>
                <Button onClick={() => restore(store)} size="sm" variant="ghost">
                  <RotateCcw /> Restaurar
                </Button>
                <Button
                  colorPalette="red"
                  onClick={() => setPurgeCandidate(store)}
                  size="sm"
                  variant="ghost"
                >
                  <Trash2 /> Excluir permanentemente
                </Button>
              </HStack>
            </Flex>
          ))}
        </Stack>
      ) : null}

      <ConfirmDialog
        description={
          deleteCandidate
            ? `Remover “${deleteCandidate.name}”? Snapshots já gravados no histórico serão preservados.`
            : ''
        }
        onCancel={() => setDeleteCandidate(null)}
        onConfirm={() => {
          if (deleteCandidate) remove(deleteCandidate);
        }}
        open={deleteCandidate !== null}
        title="Remover estabelecimento"
      />
      <ConfirmDialog
        confirming={purging}
        description={
          purgeCandidate
            ? `Excluir “${purgeCandidate.name}” permanentemente? Históricos manterão o nome salvo no momento da compra.`
            : ''
        }
        onCancel={() => setPurgeCandidate(null)}
        onConfirm={() => void purge()}
        open={purgeCandidate !== null}
        title="Excluir estabelecimento permanentemente?"
      />
    </Stack>
  );
}
