import {
  Badge,
  Button,
  CloseButton,
  Dialog,
  Field,
  Flex,
  HStack,
  Input,
  Portal,
  Stack,
  Text,
} from '@chakra-ui/react';
import { Archive, Pencil, Plus, RotateCcw, Settings2, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';

import type { PersonalTag, Unit } from '@/shared/types';
import { normalizeSearchText } from '@/shared/utils';

import {
  createPersonalTag,
  createPersonalUnit,
  restorePersonalTag,
  restorePersonalUnit,
  setPersonalTagArchived,
  setPersonalUnitArchived,
  softDeletePersonalTag,
  softDeletePersonalUnit,
  updatePersonalTag,
  updatePersonalUnit,
} from '../application';
import { STANDARD_CATALOG_UNITS } from '@/features/catalog/domain';
import type { ItemReferenceData } from '../domain';
import { useItemFeature } from './ItemFeatureContext';
import { mapItemErrorToMessage } from './itemErrorMessage';
import { itemToaster } from './itemToaster';

export interface ItemReferenceManagerProps {
  readonly referenceData: ItemReferenceData;
}

type ReferenceTab = 'units' | 'tags';

function UnitRow({ unit }: { readonly unit: Unit }) {
  const { actorUid, referenceRepository } = useItemFeature();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(unit.name);
  const [abbreviation, setAbbreviation] = useState(unit.abbreviation);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>, message: string): Promise<boolean> => {
    setBusy(true);
    try {
      await action();
      itemToaster.create({ title: message, type: 'success' });
      return true;
    } catch (error: unknown) {
      itemToaster.create({
        title: 'Não foi possível alterar a unidade.',
        description: mapItemErrorToMessage(error),
        type: 'error',
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack borderColor="app.border" borderRadius="control" borderWidth="1px" gap="2" p="3">
      {editing ? (
        <Flex align="end" direction={{ base: 'column', sm: 'row' }} gap="2">
          <Field.Root>
            <Field.Label>Nome</Field.Label>
            <Input onChange={(event) => setName(event.currentTarget.value)} value={name} />
          </Field.Root>
          <Field.Root maxW={{ sm: '8rem' }}>
            <Field.Label>Abreviação</Field.Label>
            <Input
              onChange={(event) => setAbbreviation(event.currentTarget.value)}
              value={abbreviation}
            />
          </Field.Root>
          <Button
            loading={busy}
            onClick={() =>
              void run(
                () =>
                  updatePersonalUnit(referenceRepository, actorUid, unit, { name, abbreviation }),
                'Unidade atualizada.',
              ).then((saved) => {
                if (saved) setEditing(false);
              })
            }
          >
            Salvar
          </Button>
        </Flex>
      ) : (
        <Flex align="center" gap="2" justify="space-between" wrap="wrap">
          <Stack gap="0">
            <HStack>
              <Text fontWeight="semibold">{unit.name}</Text>
              <Badge variant="outline">{unit.abbreviation}</Badge>
              {unit.deletedAt != null ? (
                <Badge colorPalette="red">Removida</Badge>
              ) : unit.archived ? (
                <Badge>Arquivada</Badge>
              ) : null}
            </HStack>
          </Stack>
          <HStack>
            {unit.deletedAt != null ? (
              <Button
                loading={busy}
                onClick={() =>
                  void run(
                    () => restorePersonalUnit(referenceRepository, actorUid, unit),
                    'Unidade restaurada.',
                  )
                }
                size="sm"
                variant="outline"
              >
                <RotateCcw aria-hidden="true" /> Restaurar
              </Button>
            ) : (
              <>
                <Button onClick={() => setEditing(true)} size="sm" variant="ghost">
                  <Pencil aria-hidden="true" /> Editar
                </Button>
                <Button
                  loading={busy}
                  onClick={() =>
                    void run(
                      () =>
                        setPersonalUnitArchived(
                          referenceRepository,
                          actorUid,
                          unit,
                          !unit.archived,
                        ),
                      unit.archived ? 'Unidade desarquivada.' : 'Unidade arquivada.',
                    )
                  }
                  size="sm"
                  variant="ghost"
                >
                  {unit.archived ? (
                    <RotateCcw aria-hidden="true" />
                  ) : (
                    <Archive aria-hidden="true" />
                  )}
                  {unit.archived ? 'Desarquivar' : 'Arquivar'}
                </Button>
                <Button
                  colorPalette="red"
                  loading={busy}
                  onClick={() =>
                    void run(
                      () => softDeletePersonalUnit(referenceRepository, actorUid, unit),
                      'Unidade removida.',
                    )
                  }
                  size="sm"
                  variant="ghost"
                >
                  <Trash2 aria-hidden="true" /> Remover
                </Button>
              </>
            )}
          </HStack>
        </Flex>
      )}
    </Stack>
  );
}

function TagRow({ tag }: { readonly tag: PersonalTag }) {
  const { actorUid, referenceRepository } = useItemFeature();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(tag.name);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>, message: string): Promise<boolean> => {
    setBusy(true);
    try {
      await action();
      itemToaster.create({ title: message, type: 'success' });
      return true;
    } catch (error: unknown) {
      itemToaster.create({
        title: 'Não foi possível alterar a tag.',
        description: mapItemErrorToMessage(error),
        type: 'error',
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <Flex
      align={{ base: 'stretch', sm: 'center' }}
      borderColor="app.border"
      borderRadius="control"
      borderWidth="1px"
      direction={{ base: 'column', sm: 'row' }}
      gap="2"
      justify="space-between"
      p="3"
    >
      {editing ? (
        <HStack flex="1">
          <Input
            aria-label="Nome da tag"
            onChange={(event) => setName(event.currentTarget.value)}
            value={name}
          />
          <Button
            loading={busy}
            onClick={() =>
              void run(
                () => updatePersonalTag(referenceRepository, actorUid, tag, name),
                'Tag atualizada.',
              ).then((saved) => {
                if (saved) setEditing(false);
              })
            }
          >
            Salvar
          </Button>
        </HStack>
      ) : (
        <HStack>
          <Text fontWeight="semibold">{tag.name}</Text>
          {tag.deletedAt != null ? (
            <Badge colorPalette="red">Removida</Badge>
          ) : tag.archived ? (
            <Badge>Arquivada</Badge>
          ) : null}
        </HStack>
      )}
      {!editing ? (
        <HStack>
          {tag.deletedAt != null ? (
            <Button
              loading={busy}
              onClick={() =>
                void run(
                  () => restorePersonalTag(referenceRepository, actorUid, tag),
                  'Tag restaurada.',
                )
              }
              size="sm"
              variant="outline"
            >
              <RotateCcw aria-hidden="true" /> Restaurar
            </Button>
          ) : (
            <>
              <Button onClick={() => setEditing(true)} size="sm" variant="ghost">
                <Pencil aria-hidden="true" /> Renomear
              </Button>
              <Button
                loading={busy}
                onClick={() =>
                  void run(
                    () => setPersonalTagArchived(referenceRepository, actorUid, tag, !tag.archived),
                    tag.archived ? 'Tag desarquivada.' : 'Tag arquivada.',
                  )
                }
                size="sm"
                variant="ghost"
              >
                {tag.archived ? <RotateCcw aria-hidden="true" /> : <Archive aria-hidden="true" />}
                {tag.archived ? 'Desarquivar' : 'Arquivar'}
              </Button>
              <Button
                colorPalette="red"
                loading={busy}
                onClick={() =>
                  void run(
                    () => softDeletePersonalTag(referenceRepository, actorUid, tag),
                    'Tag removida.',
                  )
                }
                size="sm"
                variant="ghost"
              >
                <Trash2 aria-hidden="true" /> Remover
              </Button>
            </>
          )}
        </HStack>
      ) : null}
    </Flex>
  );
}

export function ItemReferenceManager({ referenceData }: ItemReferenceManagerProps) {
  const { actorUid, referenceRepository } = useItemFeature();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<ReferenceTab>('units');
  const [query, setQuery] = useState('');
  const [newName, setNewName] = useState('');
  const [newAbbreviation, setNewAbbreviation] = useState('');
  const [busy, setBusy] = useState(false);
  const normalizedQuery = normalizeSearchText(query);
  const units = useMemo(
    () =>
      referenceData.personalUnits.filter((unit) =>
        normalizeSearchText(`${unit.name} ${unit.abbreviation}`).includes(normalizedQuery),
      ),
    [normalizedQuery, referenceData.personalUnits],
  );
  const tags = useMemo(
    () => referenceData.personalTags.filter((tag) => tag.normalizedName.includes(normalizedQuery)),
    [normalizedQuery, referenceData.personalTags],
  );

  const create = async () => {
    setBusy(true);
    try {
      if (tab === 'units') {
        await createPersonalUnit(referenceRepository, actorUid, {
          name: newName,
          abbreviation: newAbbreviation,
        });
        itemToaster.create({ title: 'Unidade criada.', type: 'success' });
      } else {
        await createPersonalTag(referenceRepository, actorUid, newName);
        itemToaster.create({ title: 'Tag criada.', type: 'success' });
      }
      setNewName('');
      setNewAbbreviation('');
    } catch (error: unknown) {
      itemToaster.create({
        title: `Não foi possível criar ${tab === 'units' ? 'a unidade' : 'a tag'}.`,
        description: mapItemErrorToMessage(error),
        type: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button onClick={() => setOpen(true)} size="sm" variant="ghost">
        <Settings2 aria-hidden="true" /> Unidades e tags
      </Button>
      <Dialog.Root
        onOpenChange={({ open: nextOpen }) => setOpen(nextOpen)}
        open={open}
        scrollBehavior="inside"
        size={{ base: 'full', md: 'xl' }}
      >
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content bg="app.elevated" maxH={{ base: '100dvh', md: '90dvh' }}>
              <Dialog.Header>
                <Dialog.Title>Unidades e tags pessoais</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                <Stack gap="4">
                  <Flex gap="2">
                    <Button
                      aria-pressed={tab === 'units'}
                      onClick={() => setTab('units')}
                      variant={tab === 'units' ? 'solid' : 'outline'}
                    >
                      Unidades
                    </Button>
                    <Button
                      aria-pressed={tab === 'tags'}
                      onClick={() => setTab('tags')}
                      variant={tab === 'tags' ? 'solid' : 'outline'}
                    >
                      Tags
                    </Button>
                  </Flex>
                  {tab === 'units' ? (
                    <Text color="app.muted" fontSize="sm">
                      As {STANDARD_CATALOG_UNITS.length} unidades padrão continuam disponíveis e não
                      podem ser alteradas. Mudanças pessoais não alteram snapshots antigos.
                    </Text>
                  ) : (
                    <Text color="app.muted" fontSize="sm">
                      Tags são privadas até serem atribuídas explicitamente a um item da lista.
                    </Text>
                  )}
                  <Flex align="end" direction={{ base: 'column', sm: 'row' }} gap="2">
                    <Field.Root flex="1">
                      <Field.Label>
                        {tab === 'units' ? 'Nome da unidade' : 'Nome da tag'}
                      </Field.Label>
                      <Input
                        onChange={(event) => setNewName(event.currentTarget.value)}
                        value={newName}
                      />
                    </Field.Root>
                    {tab === 'units' ? (
                      <Field.Root maxW={{ sm: '9rem' }}>
                        <Field.Label>Abreviação</Field.Label>
                        <Input
                          onChange={(event) => setNewAbbreviation(event.currentTarget.value)}
                          value={newAbbreviation}
                        />
                      </Field.Root>
                    ) : null}
                    <Button
                      disabled={newName.trim().length === 0}
                      loading={busy}
                      onClick={() => void create()}
                    >
                      <Plus aria-hidden="true" /> Criar
                    </Button>
                  </Flex>
                  <Input
                    aria-label={`Pesquisar ${tab === 'units' ? 'unidades' : 'tags'}`}
                    onChange={(event) => setQuery(event.currentTarget.value)}
                    placeholder={`Pesquisar ${tab === 'units' ? 'unidades' : 'tags'}`}
                    value={query}
                  />
                  <Stack gap="2">
                    {tab === 'units'
                      ? units.map((unit) => (
                          <UnitRow
                            key={`${unit.id}:${String(unit.updatedAt?.toMillis() ?? 0)}`}
                            unit={unit}
                          />
                        ))
                      : tags.map((tag) => (
                          <TagRow key={`${tag.id}:${String(tag.updatedAt.toMillis())}`} tag={tag} />
                        ))}
                    {(tab === 'units' ? units : tags).length === 0 ? (
                      <Text color="app.muted" py="4" textAlign="center">
                        Nenhum resultado.
                      </Text>
                    ) : null}
                  </Stack>
                </Stack>
              </Dialog.Body>
              <Dialog.Footer>
                <Button onClick={() => setOpen(false)}>Fechar</Button>
              </Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <CloseButton aria-label="Fechar gerenciamento" size="sm" />
              </Dialog.CloseTrigger>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </>
  );
}
