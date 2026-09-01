import {
  Badge,
  Button,
  CloseButton,
  Drawer,
  Field,
  Flex,
  HStack,
  IconButton,
  Input,
  NativeSelect,
  Portal,
  Separator,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
} from '@chakra-ui/react';
import { ExternalLink, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';

import type { ListItem, ListRole, ListType, PersonalTag, Unit } from '@/shared/types';
import { getListTypeCapabilities } from '@/features/lists/domain';
import { useOptionalSync } from '@/features/sync';

import { createPersonalTag, createPersonalUnit, updateListItemDetails } from '../application';
import {
  createItemEditorValues,
  getSelectableUnits,
  ITEM_PRIORITY_LABELS,
  ItemEditorValidationError,
  parseItemEditorValues,
  WISHLIST_STATUS_LABELS,
  type ItemEditorValues,
  type ItemReferenceData,
} from '../domain';
import { useItemFeature } from './ItemFeatureContext';
import { mapItemErrorToMessage } from './itemErrorMessage';
import { itemToaster } from './itemToaster';

export interface ItemDetailsDrawerProps {
  readonly item: ListItem | null;
  readonly listId: string;
  readonly listType: ListType;
  readonly role: ListRole;
  readonly referenceData: ItemReferenceData;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDelete: (item: ListItem) => void;
  readonly onRestore: (item: ListItem) => void;
  readonly onPurge: (item: ListItem) => void;
}

type SaveState = 'idle' | 'waiting' | 'saving' | 'saved' | 'error';

function makeLinkId(): string {
  return globalThis.crypto.randomUUID();
}

function sectionTitle(title: string, description?: string) {
  return (
    <Stack gap="0">
      <Text fontWeight="semibold">{title}</Text>
      {description ? (
        <Text color="app.muted" fontSize="xs">
          {description}
        </Text>
      ) : null}
    </Stack>
  );
}

export function ItemDetailsDrawer({
  item,
  listId,
  listType,
  onClose,
  onDelete,
  onPurge,
  onRestore,
  open,
  referenceData,
  role,
}: ItemDetailsDrawerProps) {
  const { actorUid, platformService, referenceRepository, repository } = useItemFeature();
  const sync = useOptionalSync();
  const capabilities = getListTypeCapabilities(listType);
  const editable = role !== 'viewer' && item?.deletedAt == null;
  const [createdUnits, setCreatedUnits] = useState<readonly Unit[]>([]);
  const [createdTags, setCreatedTags] = useState<readonly PersonalTag[]>([]);
  const [customUnitOpen, setCustomUnitOpen] = useState(false);
  const [customUnitName, setCustomUnitName] = useState('');
  const [customUnitAbbreviation, setCustomUnitAbbreviation] = useState('');
  const [newTag, setNewTag] = useState('');
  const [referenceBusy, setReferenceBusy] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const previousOpen = useRef(false);
  const saveSequence = useRef(0);
  const effectiveReferenceData = useMemo<ItemReferenceData>(() => {
    const units = new Map(
      [...referenceData.personalUnits, ...createdUnits].map((unit) => [unit.id, unit]),
    );
    const tags = new Map(
      [...referenceData.personalTags, ...createdTags].map((tag) => [tag.id, tag]),
    );
    return {
      ...referenceData,
      personalUnits: [...units.values()],
      personalTags: [...tags.values()],
    };
  }, [createdTags, createdUnits, referenceData]);
  const form = useForm<ItemEditorValues>({
    defaultValues: item === null ? undefined : createItemEditorValues(item, effectiveReferenceData),
    mode: 'onChange',
  });
  const {
    fields: linkFields,
    append: appendLink,
    remove: removeLink,
  } = useFieldArray({
    control: form.control,
    name: 'links',
    keyName: 'formKey',
  });
  const watchedValues = useWatch({ control: form.control });
  const watchedSignature = JSON.stringify(watchedValues);
  const selectedTags = form.watch('tags') ?? '';
  const selectableUnits = getSelectableUnits(effectiveReferenceData.personalUnits);

  useEffect(() => {
    if (open && !previousOpen.current && item !== null) {
      form.reset(createItemEditorValues(item, effectiveReferenceData));
      setSaveState('idle');
      setSaveMessage(null);
      setCreatedUnits([]);
      setCreatedTags([]);
    }
    previousOpen.current = open;
  }, [effectiveReferenceData, form, item, open]);

  const enqueueSave = useCallback((): Promise<void> => {
    if (!editable || item === null) return Promise.resolve();
    const values = form.getValues();
    let parsedValues;
    try {
      parsedValues = parseItemEditorValues(values, effectiveReferenceData);
      form.clearErrors('root');
    } catch (error: unknown) {
      const message = mapItemErrorToMessage(error);
      setSaveState('error');
      setSaveMessage(message);
      form.setError('root', { message });
      if (error instanceof ItemEditorValidationError) {
        const field = document.querySelector<HTMLElement>(`[name="${String(error.field)}"]`);
        field?.setAttribute('aria-invalid', 'true');
      }
      return Promise.reject(error instanceof Error ? error : new Error(message));
    }
    const signature = JSON.stringify(values);
    const sequence = saveSequence.current + 1;
    saveSequence.current = sequence;
    setSaveState('saving');
    setSaveMessage(null);
    const task = updateListItemDetails(repository, {
      actorUid,
      listId,
      listType,
      role,
      item,
      values: parsedValues,
    });
    // Firestore queues each call locally in invocation order. We intentionally
    // do not serialize on server acknowledgement, which may remain pending
    // while offline and would otherwise block later local edits.
    void task.then(
      () => {
        if (sequence !== saveSequence.current) return;
        if (JSON.stringify(form.getValues()) === signature) {
          form.reset(values);
          setSaveState('saved');
          setSaveMessage('Alterações salvas.');
        } else {
          setSaveState('waiting');
        }
      },
      () => undefined,
    );
    return task.catch((error: unknown) => {
      sync?.reportError(error);
      if (sequence !== saveSequence.current) throw error;
      const message = mapItemErrorToMessage(error);
      setSaveState('error');
      setSaveMessage(message);
      form.setError('root', { message });
      throw error;
    });
  }, [
    actorUid,
    editable,
    effectiveReferenceData,
    form,
    item,
    listId,
    listType,
    repository,
    role,
    sync,
  ]);

  useEffect(() => {
    if (!open || !editable || !form.formState.isDirty) return undefined;
    setSaveState('waiting');
    setSaveMessage('Alterações aguardando salvamento…');
    const timer = window.setTimeout(() => {
      void enqueueSave().catch(() => undefined);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [editable, enqueueSave, form.formState.isDirty, open, watchedSignature]);

  const addPersonalUnit = async () => {
    setReferenceBusy(true);
    try {
      const unit = await createPersonalUnit(referenceRepository, actorUid, {
        name: customUnitName,
        abbreviation: customUnitAbbreviation,
      });
      setCreatedUnits((current) => [...current, unit]);
      form.setValue('unitKey', `personal:${unit.id}`, { shouldDirty: true });
      setCustomUnitName('');
      setCustomUnitAbbreviation('');
      setCustomUnitOpen(false);
      itemToaster.create({ title: 'Unidade criada.', type: 'success' });
    } catch (error: unknown) {
      sync?.reportError(error);
      itemToaster.create({
        title: 'Não foi possível criar a unidade.',
        description: mapItemErrorToMessage(error),
        type: 'error',
      });
    } finally {
      setReferenceBusy(false);
    }
  };

  const addPersonalTag = async () => {
    setReferenceBusy(true);
    try {
      const tag = await createPersonalTag(referenceRepository, actorUid, newTag);
      setCreatedTags((current) => [...current, tag]);
      const currentTags = form.getValues('tags').trim();
      form.setValue('tags', currentTags.length === 0 ? tag.name : `${currentTags}, ${tag.name}`, {
        shouldDirty: true,
      });
      setNewTag('');
      itemToaster.create({ title: 'Tag criada e atribuída.', type: 'success' });
    } catch (error: unknown) {
      sync?.reportError(error);
      itemToaster.create({
        title: 'Não foi possível criar a tag.',
        description: mapItemErrorToMessage(error),
        type: 'error',
      });
    } finally {
      setReferenceBusy(false);
    }
  };

  const toggleSuggestedTag = (tag: string) => {
    const values = selectedTags
      .split(/[,;]/)
      .map((value) => value.trim())
      .filter(Boolean);
    const selected = values.some(
      (value) => value.toLocaleLowerCase('pt-BR') === tag.toLocaleLowerCase('pt-BR'),
    );
    form.setValue(
      'tags',
      (selected
        ? values.filter(
            (value) => value.toLocaleLowerCase('pt-BR') !== tag.toLocaleLowerCase('pt-BR'),
          )
        : [...values, tag]
      ).join(', '),
      { shouldDirty: true },
    );
  };

  const requestClose = () => {
    if (!editable || !form.formState.isDirty) {
      onClose();
      return;
    }
    void enqueueSave().catch(() => undefined);
    onClose();
  };

  return (
    <Drawer.Root
      lazyMount
      onOpenChange={({ open: nextOpen }) => {
        if (!nextOpen) requestClose();
      }}
      open={open}
      placement={{ base: 'bottom', md: 'end' }}
      size={{ base: 'full', md: 'md' }}
      unmountOnExit
    >
      <Portal>
        <Drawer.Backdrop />
        <Drawer.Positioner>
          <Drawer.Content
            bg="app.elevated"
            borderRadius={{ base: 'none', md: 'floating' }}
            maxH={{ base: '100dvh', md: '100dvh' }}
          >
            <Drawer.Header>
              <Stack gap="1" minW="0">
                <Drawer.Title>{item?.name ?? 'Detalhes do item'}</Drawer.Title>
                <Drawer.Description>
                  {item?.deletedAt != null
                    ? 'Item removido'
                    : editable
                      ? 'As alterações são salvas automaticamente.'
                      : 'Você possui acesso somente para visualização.'}
                </Drawer.Description>
              </Stack>
            </Drawer.Header>
            <Drawer.Body>
              {item === null ? null : item.deletedAt != null ? (
                <Stack gap="5">
                  <Text>
                    Este item não aparece na lista normal. Restaure-o para voltar a editar ou
                    exclua-o permanentemente.
                  </Text>
                  <Button onClick={() => onRestore(item)} variant="outline">
                    <RotateCcw aria-hidden="true" /> Restaurar item
                  </Button>
                  {role === 'owner' ? (
                    <Button colorPalette="red" onClick={() => onPurge(item)} variant="outline">
                      <Trash2 aria-hidden="true" /> Excluir permanentemente
                    </Button>
                  ) : null}
                </Stack>
              ) : (
                <Stack as="form" gap="6" onSubmit={(event) => event.preventDefault()}>
                  <Stack gap="3">
                    {sectionTitle('Informações principais')}
                    <Field.Root required>
                      <Field.Label>Nome</Field.Label>
                      <Input disabled={!editable} {...form.register('name')} />
                    </Field.Root>
                    <SimpleGrid columns={{ base: 1, sm: 2 }} gap="3">
                      <Field.Root>
                        <Field.Label>Quantidade</Field.Label>
                        <Input
                          disabled={!editable}
                          inputMode="decimal"
                          placeholder="Ex.: 1,5"
                          {...form.register('quantity')}
                        />
                      </Field.Root>
                      <Field.Root>
                        <Field.Label>Unidade</Field.Label>
                        <NativeSelect.Root disabled={!editable}>
                          <NativeSelect.Field {...form.register('unitKey')}>
                            <option value="">Sem unidade</option>
                            <optgroup label="Unidades padrão">
                              {selectableUnits
                                .filter((unit) => unit.source === 'standard')
                                .map((unit) => (
                                  <option key={unit.key} value={unit.key}>
                                    {unit.reference.name} ({unit.reference.abbreviation})
                                  </option>
                                ))}
                            </optgroup>
                            {selectableUnits.some((unit) => unit.source === 'personal') ? (
                              <optgroup label="Minhas unidades">
                                {selectableUnits
                                  .filter((unit) => unit.source === 'personal')
                                  .map((unit) => (
                                    <option key={unit.key} value={unit.key}>
                                      {unit.reference.name} ({unit.reference.abbreviation})
                                    </option>
                                  ))}
                              </optgroup>
                            ) : null}
                          </NativeSelect.Field>
                          <NativeSelect.Indicator />
                        </NativeSelect.Root>
                      </Field.Root>
                    </SimpleGrid>
                    {editable ? (
                      customUnitOpen ? (
                        <Flex align="end" direction={{ base: 'column', sm: 'row' }} gap="2">
                          <Field.Root flex="1">
                            <Field.Label>Nova unidade</Field.Label>
                            <Input
                              onChange={(event) => setCustomUnitName(event.currentTarget.value)}
                              placeholder="Ex.: fardo"
                              value={customUnitName}
                            />
                          </Field.Root>
                          <Field.Root width={{ base: 'full', sm: '8rem' }}>
                            <Field.Label>Abreviação</Field.Label>
                            <Input
                              onChange={(event) =>
                                setCustomUnitAbbreviation(event.currentTarget.value)
                              }
                              placeholder="fd"
                              value={customUnitAbbreviation}
                            />
                          </Field.Root>
                          <Button loading={referenceBusy} onClick={() => void addPersonalUnit()}>
                            Criar
                          </Button>
                        </Flex>
                      ) : (
                        <Button
                          alignSelf="flex-start"
                          onClick={() => setCustomUnitOpen(true)}
                          size="sm"
                          variant="ghost"
                        >
                          <Plus aria-hidden="true" /> Unidade personalizada
                        </Button>
                      )
                    ) : null}
                    <Field.Root>
                      <Field.Label>Categoria</Field.Label>
                      <NativeSelect.Root disabled={!editable}>
                        <NativeSelect.Field {...form.register('categoryId')}>
                          <option value="">Sem categoria</option>
                          {effectiveReferenceData.categories.map((category) => (
                            <option key={`${category.source}:${category.id}`} value={category.id}>
                              {category.name}
                            </option>
                          ))}
                        </NativeSelect.Field>
                        <NativeSelect.Indicator />
                      </NativeSelect.Root>
                    </Field.Root>
                    <Field.Root>
                      <Field.Label>Observações</Field.Label>
                      <Textarea
                        disabled={!editable}
                        maxLength={4_000}
                        placeholder="Detalhes úteis, marca ou preferência"
                        rows={4}
                        {...form.register('notes')}
                      />
                    </Field.Root>
                  </Stack>

                  <Separator />
                  <Stack gap="3">
                    {sectionTitle(
                      'Tags',
                      'Somente tags explicitamente atribuídas passam a fazer parte da lista.',
                    )}
                    <Field.Root>
                      <Field.Label>Tags separadas por vírgula</Field.Label>
                      <Input disabled={!editable} {...form.register('tags')} />
                    </Field.Root>
                    <Flex gap="2" wrap="wrap">
                      {effectiveReferenceData.personalTags
                        .filter((tag) => !tag.archived && tag.deletedAt == null)
                        .map((tag) => {
                          const selected = selectedTags
                            .toLocaleLowerCase('pt-BR')
                            .split(/[,;]/)
                            .map((value) => value.trim())
                            .includes(tag.name.toLocaleLowerCase('pt-BR'));
                          return (
                            <Button
                              aria-pressed={selected}
                              disabled={!editable}
                              key={tag.id}
                              onClick={() => toggleSuggestedTag(tag.name)}
                              size="xs"
                              variant={selected ? 'solid' : 'outline'}
                            >
                              {tag.name}
                            </Button>
                          );
                        })}
                    </Flex>
                    {editable ? (
                      <HStack align="end">
                        <Field.Root>
                          <Field.Label>Nova tag pessoal</Field.Label>
                          <Input
                            onChange={(event) => setNewTag(event.currentTarget.value)}
                            placeholder="Ex.: urgente"
                            value={newTag}
                          />
                        </Field.Root>
                        <Button
                          disabled={newTag.trim().length === 0}
                          loading={referenceBusy}
                          onClick={() => void addPersonalTag()}
                        >
                          Criar
                        </Button>
                      </HStack>
                    ) : null}
                  </Stack>

                  {capabilities.supportsPriority || capabilities.supportsWishlistStatus ? (
                    <>
                      <Separator />
                      <SimpleGrid columns={{ base: 1, sm: 2 }} gap="3">
                        {capabilities.supportsPriority ? (
                          <Field.Root>
                            <Field.Label>Prioridade</Field.Label>
                            <NativeSelect.Root disabled={!editable}>
                              <NativeSelect.Field {...form.register('priority')}>
                                <option value="">Sem prioridade</option>
                                {Object.entries(ITEM_PRIORITY_LABELS).map(([value, label]) => (
                                  <option key={value} value={value}>
                                    {label}
                                  </option>
                                ))}
                              </NativeSelect.Field>
                              <NativeSelect.Indicator />
                            </NativeSelect.Root>
                          </Field.Root>
                        ) : null}
                        {capabilities.supportsWishlistStatus ? (
                          <Field.Root>
                            <Field.Label>Status da wishlist</Field.Label>
                            <NativeSelect.Root disabled={!editable}>
                              <NativeSelect.Field {...form.register('wishlistStatus')}>
                                <option value="">Sem status</option>
                                {Object.entries(WISHLIST_STATUS_LABELS).map(([value, label]) => (
                                  <option key={value} value={value}>
                                    {label}
                                  </option>
                                ))}
                              </NativeSelect.Field>
                              <NativeSelect.Indicator />
                            </NativeSelect.Root>
                          </Field.Root>
                        ) : null}
                      </SimpleGrid>
                    </>
                  ) : null}

                  {capabilities.supportsPrices ? (
                    <>
                      <Separator />
                      <Stack gap="3">
                        {sectionTitle(
                          'Preços',
                          'Deixe o total vazio para calculá-lo automaticamente pela quantidade.',
                        )}
                        <SimpleGrid columns={{ base: 1, sm: 2 }} gap="3">
                          <Field.Root>
                            <Field.Label>Preço unitário estimado</Field.Label>
                            <Input
                              disabled={!editable}
                              inputMode="decimal"
                              placeholder="R$ 0,00"
                              {...form.register('estimatedUnitPrice')}
                            />
                          </Field.Root>
                          <Field.Root>
                            <Field.Label>Total estimado</Field.Label>
                            <Input
                              disabled={!editable}
                              inputMode="decimal"
                              placeholder="Calculado automaticamente"
                              {...form.register('estimatedTotalPrice')}
                            />
                          </Field.Root>
                          <Field.Root>
                            <Field.Label>Preço unitário pago</Field.Label>
                            <Input
                              disabled={!editable}
                              inputMode="decimal"
                              placeholder="R$ 0,00"
                              {...form.register('paidUnitPrice')}
                            />
                          </Field.Root>
                          <Field.Root>
                            <Field.Label>Total pago</Field.Label>
                            <Input
                              disabled={!editable}
                              inputMode="decimal"
                              placeholder="Calculado automaticamente"
                              {...form.register('paidTotalPrice')}
                            />
                          </Field.Root>
                        </SimpleGrid>
                      </Stack>
                    </>
                  ) : null}

                  {capabilities.supportsStores || capabilities.supportsTargetPerson ? (
                    <>
                      <Separator />
                      <SimpleGrid columns={{ base: 1, sm: 2 }} gap="3">
                        {capabilities.supportsStores ? (
                          <Field.Root>
                            <Field.Label>Estabelecimento específico</Field.Label>
                            <Input
                              disabled={!editable}
                              placeholder="Opcional"
                              {...form.register('storeNameSnapshot', {
                                onChange: () =>
                                  form.setValue('storeOverrideId', '', { shouldDirty: true }),
                              })}
                            />
                            <Field.HelperText>
                              Na compra, pode substituir o estabelecimento padrão da sessão.
                            </Field.HelperText>
                          </Field.Root>
                        ) : null}
                        {capabilities.supportsTargetPerson ? (
                          <Field.Root>
                            <Field.Label>Pessoa que receberá</Field.Label>
                            <Input
                              disabled={!editable}
                              placeholder="Ex.: Bel"
                              {...form.register('targetPerson')}
                            />
                          </Field.Root>
                        ) : null}
                      </SimpleGrid>
                    </>
                  ) : null}

                  {capabilities.supportsRecurrence ? (
                    <>
                      <Separator />
                      <Stack gap="3">
                        {sectionTitle('Recorrência')}
                        <SimpleGrid columns={{ base: 1, sm: 2 }} gap="3">
                          <Field.Root>
                            <Field.Label>Frequência</Field.Label>
                            <NativeSelect.Root disabled={!editable}>
                              <NativeSelect.Field {...form.register('recurrenceType')}>
                                <option value="">Não recorrente</option>
                                <option value="weekly">Semanal</option>
                                <option value="monthly">Mensal</option>
                              </NativeSelect.Field>
                              <NativeSelect.Indicator />
                            </NativeSelect.Root>
                          </Field.Root>
                          <Field.Root>
                            <Field.Label>Intervalo</Field.Label>
                            <Input
                              disabled={!editable || !form.watch('recurrenceType')}
                              inputMode="numeric"
                              min="1"
                              type="number"
                              {...form.register('recurrenceInterval')}
                            />
                          </Field.Root>
                        </SimpleGrid>
                      </Stack>
                    </>
                  ) : null}

                  {capabilities.supportsLinks ? (
                    <>
                      <Separator />
                      <Stack gap="3">
                        <Flex align="center" justify="space-between">
                          {sectionTitle('Links', 'URLs http ou https; até 10 por item.')}
                          {editable && linkFields.length < 10 ? (
                            <Button
                              onClick={() => appendLink({ id: makeLinkId(), label: '', url: '' })}
                              size="sm"
                              variant="outline"
                            >
                              <Plus aria-hidden="true" /> Link
                            </Button>
                          ) : null}
                        </Flex>
                        {linkFields.length === 0 ? (
                          <Text color="app.muted" fontSize="sm">
                            Nenhum link adicionado.
                          </Text>
                        ) : null}
                        {linkFields.map((link, index) => (
                          <Stack
                            borderColor="app.border"
                            borderRadius="control"
                            borderWidth="1px"
                            gap="2"
                            key={link.formKey}
                            p="3"
                          >
                            <HStack align="end">
                              <Field.Root>
                                <Field.Label>Rótulo</Field.Label>
                                <Input
                                  disabled={!editable}
                                  placeholder="Ex.: Loja oficial"
                                  {...form.register(`links.${index}.label`)}
                                />
                              </Field.Root>
                              {editable ? (
                                <IconButton
                                  aria-label="Remover link"
                                  colorPalette="red"
                                  onClick={() => removeLink(index)}
                                  variant="ghost"
                                >
                                  <Trash2 />
                                </IconButton>
                              ) : null}
                            </HStack>
                            <HStack align="end">
                              <Field.Root>
                                <Field.Label>URL</Field.Label>
                                <Input
                                  disabled={!editable}
                                  inputMode="url"
                                  placeholder="https://..."
                                  {...form.register(`links.${index}.url`)}
                                />
                              </Field.Root>
                              {link.url ? (
                                <IconButton
                                  aria-label={`Abrir ${link.label || 'link'}`}
                                  onClick={() =>
                                    void platformService.openExternalUrl(
                                      form.getValues(`links.${index}.url`),
                                    )
                                  }
                                  variant="outline"
                                >
                                  <ExternalLink />
                                </IconButton>
                              ) : null}
                            </HStack>
                          </Stack>
                        ))}
                      </Stack>
                    </>
                  ) : null}

                  {form.formState.errors.root?.message ? (
                    <Text color="app.danger" role="alert">
                      {form.formState.errors.root.message}
                    </Text>
                  ) : null}
                </Stack>
              )}
            </Drawer.Body>
            {item !== null && item.deletedAt == null ? (
              <Drawer.Footer>
                <Flex align="center" gap="3" justify="space-between" width="full" wrap="wrap">
                  <HStack color={saveState === 'error' ? 'app.danger' : 'app.muted'} fontSize="sm">
                    {saveState === 'saving' || saveState === 'waiting' ? (
                      <Badge colorPalette="orange">
                        {saveState === 'saving' ? 'Salvando…' : 'Pendente'}
                      </Badge>
                    ) : saveState === 'saved' ? (
                      <Badge colorPalette="green">Salvo</Badge>
                    ) : null}
                    {saveMessage ? <Text>{saveMessage}</Text> : null}
                  </HStack>
                  <HStack>
                    {editable ? (
                      <Button colorPalette="red" onClick={() => onDelete(item)} variant="ghost">
                        <Trash2 aria-hidden="true" /> Remover
                      </Button>
                    ) : null}
                    {editable && form.formState.isDirty ? (
                      <Button
                        loading={saveState === 'saving'}
                        onClick={() => void enqueueSave().catch(() => undefined)}
                        variant="outline"
                      >
                        Salvar agora
                      </Button>
                    ) : null}
                    <Button onClick={requestClose}>Fechar</Button>
                  </HStack>
                </Flex>
              </Drawer.Footer>
            ) : null}
            <Drawer.CloseTrigger asChild>
              <CloseButton aria-label="Fechar detalhes" size="sm" />
            </Drawer.CloseTrigger>
          </Drawer.Content>
        </Drawer.Positioner>
      </Portal>
    </Drawer.Root>
  );
}
