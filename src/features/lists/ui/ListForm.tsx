import {
  Button,
  Field,
  Flex,
  Input,
  NativeSelect,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
} from '@chakra-ui/react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Check, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';

import type { AppList, CompletedItemsBehavior, SortMode } from '@/shared/types';
import { mapErrorToMessage, parseCurrency } from '@/shared/utils';
import { COMPLETED_ITEMS_BEHAVIORS, LIST_TYPES, SORT_MODES } from '@/shared/types';
import { descriptionSchema, nameSchema } from '@/shared/validation/primitives';

import { createList, createListFromTemplate, updateList } from '../application';
import {
  getListTypeCapabilities,
  getListTypeDefinition,
  isSortModeAvailable,
  listTypeDefinitions,
} from '../domain';
import { useListFeature } from './ListFeatureContext';
import { useListCategories, useListTemplates } from './useListRepository';

const SORT_MODE_LABELS: Readonly<Record<SortMode, string>> = Object.freeze({
  category: 'Categoria',
  alphabetical: 'Ordem alfabética',
  created_at: 'Data de criação',
  priority: 'Prioridade',
  manual: 'Ordem manual',
});

const COMPLETED_BEHAVIOR_LABELS: Readonly<Record<CompletedItemsBehavior, string>> = Object.freeze({
  move_to_bottom: 'Mover concluídos para baixo',
  keep_position: 'Manter na posição',
  collapse: 'Recolher concluídos',
});

const listFormSchema = z.object({
  name: nameSchema,
  description: z.string().max(2_000, 'Use no máximo 2.000 caracteres.'),
  type: z.enum(LIST_TYPES),
  categoryId: z.string(),
  budget: z
    .string()
    .refine(
      (value) => value.trim().length === 0 || parseCurrency(value) !== null,
      'Informe um valor válido.',
    ),
  sortMode: z.enum(SORT_MODES),
  completedItemsBehavior: z.enum(COMPLETED_ITEMS_BEHAVIORS),
});

export type ListFormValues = z.infer<typeof listFormSchema>;

export interface ListFormProps {
  readonly list?: AppList;
  readonly onSaved?: (listId: string) => void;
  readonly onCancel?: () => void;
}

function defaultValuesFor(list?: AppList): ListFormValues {
  const initialType = list?.type ?? 'shopping';
  const capabilities = getListTypeCapabilities(initialType);
  return {
    name: list?.name ?? '',
    description: list?.description ?? '',
    type: initialType,
    categoryId: list?.categoryId ?? '',
    budget: list?.budgetCents == null ? '' : (list.budgetCents / 100).toFixed(2).replace('.', ','),
    sortMode: list?.sortMode ?? capabilities.defaultSortMode,
    completedItemsBehavior:
      list?.completedItemsBehavior ?? capabilities.defaultCompletedItemsBehavior,
  };
}

export function ListForm({ list, onCancel, onSaved }: ListFormProps) {
  const { actorUid, repository } = useListFeature();
  const categories = useListCategories();
  const templates = useListTemplates(list === undefined);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    control,
    formState: { errors, isSubmitting, dirtyFields },
    handleSubmit,
    register,
    setValue,
  } = useForm<ListFormValues>({
    defaultValues: defaultValuesFor(list),
    resolver: zodResolver(listFormSchema),
  });
  const selectedType = useWatch({ control, name: 'type' });
  const capabilities = getListTypeCapabilities(selectedType);
  const definition = getListTypeDefinition(selectedType);
  const activeCategories = useMemo(
    () => categories.value.filter((category) => !category.archived && category.deletedAt == null),
    [categories.value],
  );
  const selectedTemplate = useMemo(
    () => templates.value.find((template) => template.id === selectedTemplateId) ?? null,
    [selectedTemplateId, templates.value],
  );

  useEffect(() => {
    if (list !== undefined || dirtyFields.sortMode) return;
    setValue('sortMode', capabilities.defaultSortMode);
    setValue('completedItemsBehavior', capabilities.defaultCompletedItemsBehavior);
  }, [capabilities, dirtyFields.sortMode, list, setValue, selectedType]);

  const applyTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const template = templates.value.find((entry) => entry.id === templateId);
    if (template === undefined) return;
    const templateCapabilities = getListTypeCapabilities(template.listType);
    setValue('name', template.name, { shouldDirty: true, shouldValidate: true });
    setValue('description', template.description ?? '', {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue('type', template.listType, { shouldDirty: true, shouldValidate: true });
    setValue('categoryId', '', { shouldDirty: true });
    setValue('budget', '', { shouldDirty: true, shouldValidate: true });
    setValue('sortMode', template.suggestedSortMode ?? templateCapabilities.defaultSortMode, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue('completedItemsBehavior', templateCapabilities.defaultCompletedItemsBehavior, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const selectType = (type: (typeof LIST_TYPES)[number]) => {
    if (selectedTemplate !== null && selectedTemplate.listType !== type) {
      setSelectedTemplateId('');
    }
    const nextCapabilities = getListTypeCapabilities(type);
    setValue('type', type, { shouldDirty: true, shouldValidate: true });
    setValue('sortMode', nextCapabilities.defaultSortMode, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue('completedItemsBehavior', nextCapabilities.defaultCompletedItemsBehavior, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const submit = handleSubmit(async (values) => {
    setSubmitError(null);
    const category = activeCategories.find((entry) => entry.id === values.categoryId);
    const budgetCents = values.budget.trim().length === 0 ? null : parseCurrency(values.budget);

    try {
      if (list === undefined) {
        const input = {
          name: values.name,
          description: descriptionSchema.parse(values.description),
          type: values.type,
          categoryId: category?.id ?? null,
          categoryNameSnapshot: category?.name ?? null,
          budgetCents,
          sortMode: values.sortMode,
          completedItemsBehavior: values.completedItemsBehavior,
        } as const;
        const created =
          selectedTemplate === null
            ? await createList(repository, actorUid, input)
            : await createListFromTemplate(repository, actorUid, selectedTemplate, input);
        onSaved?.(created.id);
      } else {
        await updateList(repository, actorUid, list, {
          name: values.name,
          description: descriptionSchema.parse(values.description),
          categoryId: category?.id ?? null,
          categoryNameSnapshot: category?.name ?? null,
          budgetCents,
          sortMode: values.sortMode,
          completedItemsBehavior: values.completedItemsBehavior,
        });
        onSaved?.(list.id);
      }
    } catch (error: unknown) {
      setSubmitError(mapErrorToMessage(error));
    }
  });

  return (
    <Stack asChild gap="6">
      <form noValidate onSubmit={(event) => void submit(event)}>
        {list === undefined ? (
          <Field.Root invalid={templates.error !== null}>
            <Field.Label>Template inicial</Field.Label>
            <NativeSelect.Root disabled={templates.loading}>
              <NativeSelect.Field
                aria-label="Template inicial"
                onChange={(event) => applyTemplate(event.currentTarget.value)}
                value={selectedTemplateId}
              >
                <option value="">Configurar manualmente</option>
                {templates.value.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
            {templates.loading ? (
              <Field.HelperText>Carregando templates…</Field.HelperText>
            ) : selectedTemplate !== null ? (
              <Field.HelperText>
                {selectedTemplate.description ?? 'Configuração inicial editável.'}{' '}
                {selectedTemplate.items.length === 1
                  ? '1 item sugerido será criado.'
                  : `${selectedTemplate.items.length} itens sugeridos serão criados.`}
              </Field.HelperText>
            ) : (
              <Field.HelperText>
                Templates apenas preenchem uma configuração inicial; eles não são novos tipos.
              </Field.HelperText>
            )}
            {templates.error !== null ? (
              <Flex align="center" gap="2">
                <Field.ErrorText>Não foi possível carregar os templates.</Field.ErrorText>
                <Button onClick={templates.retry} size="xs" type="button" variant="ghost">
                  Tentar novamente
                </Button>
              </Flex>
            ) : null}
          </Field.Root>
        ) : null}

        <Field.Root invalid={errors.name !== undefined} required>
          <Field.Label>
            Nome <Field.RequiredIndicator />
          </Field.Label>
          <Input
            autoComplete="off"
            placeholder="Ex.: Compras Setembro 2026"
            {...register('name')}
          />
          <Field.ErrorText>{errors.name?.message}</Field.ErrorText>
        </Field.Root>

        <Field.Root invalid={errors.type !== undefined} required>
          <Field.Label>
            Tipo <Field.RequiredIndicator />
          </Field.Label>
          <SimpleGrid columns={{ base: 1, sm: 2 }} gap="2" width="full">
            {LIST_TYPES.map((type) => {
              const typeDefinition = listTypeDefinitions[type];
              const selected = selectedType === type;
              return (
                <Button
                  aria-pressed={selected}
                  colorPalette="teal"
                  disabled={list !== undefined}
                  height="auto"
                  justifyContent="flex-start"
                  key={type}
                  onClick={() => selectType(type)}
                  py="3"
                  type="button"
                  variant={selected ? 'solid' : 'outline'}
                  whiteSpace="normal"
                >
                  <Stack align="flex-start" gap="0" textAlign="left">
                    <Text fontWeight="semibold">{typeDefinition.label}</Text>
                    <Text fontSize="xs" opacity={selected ? 0.9 : 0.72}>
                      {typeDefinition.description}
                    </Text>
                  </Stack>
                  {selected ? <Check aria-hidden="true" /> : null}
                </Button>
              );
            })}
          </SimpleGrid>
          {list !== undefined ? (
            <Field.HelperText>
              O tipo não muda depois da criação. Duplique a lista para usar outro tipo.
            </Field.HelperText>
          ) : null}
          <Field.ErrorText>{errors.type?.message}</Field.ErrorText>
        </Field.Root>

        <Field.Root invalid={errors.description !== undefined}>
          <Field.Label>Descrição</Field.Label>
          <Textarea
            autoresize
            maxH="12rem"
            placeholder="Informações úteis sobre esta lista"
            {...register('description')}
          />
          <Field.ErrorText>{errors.description?.message}</Field.ErrorText>
        </Field.Root>

        <Flex direction={{ base: 'column', md: 'row' }} gap="4">
          <Field.Root flex="1">
            <Field.Label>Categoria</Field.Label>
            <NativeSelect.Root>
              <NativeSelect.Field {...register('categoryId')}>
                <option value="">Sem categoria</option>
                {activeCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
            {categories.loading ? (
              <Field.HelperText>Carregando categorias…</Field.HelperText>
            ) : null}
          </Field.Root>

          {capabilities.supportsBudget ? (
            <Field.Root flex="1" invalid={errors.budget !== undefined}>
              <Field.Label>Orçamento</Field.Label>
              <Input inputMode="decimal" placeholder="R$ 0,00" {...register('budget')} />
              <Field.ErrorText>{errors.budget?.message}</Field.ErrorText>
            </Field.Root>
          ) : null}
        </Flex>

        <Flex direction={{ base: 'column', md: 'row' }} gap="4">
          <Field.Root flex="1">
            <Field.Label>Ordenar itens por</Field.Label>
            <NativeSelect.Root>
              <NativeSelect.Field {...register('sortMode')}>
                {SORT_MODES.filter((mode) => isSortModeAvailable(selectedType, mode)).map(
                  (mode) => (
                    <option key={mode} value={mode}>
                      {SORT_MODE_LABELS[mode]}
                    </option>
                  ),
                )}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
          </Field.Root>
          <Field.Root flex="1">
            <Field.Label>Itens concluídos</Field.Label>
            <NativeSelect.Root>
              <NativeSelect.Field {...register('completedItemsBehavior')}>
                {COMPLETED_ITEMS_BEHAVIORS.map((behavior) => (
                  <option key={behavior} value={behavior}>
                    {COMPLETED_BEHAVIOR_LABELS[behavior]}
                  </option>
                ))}
              </NativeSelect.Field>
              <NativeSelect.Indicator />
            </NativeSelect.Root>
          </Field.Root>
        </Flex>

        <Text color="app.muted" fontSize="sm">
          {definition.description}. Alterações posteriores são salvas neste formulário sem mudar o
          tipo.
        </Text>

        {submitError !== null ? (
          <Text color="app.danger" role="alert">
            {submitError}
          </Text>
        ) : null}

        <Flex direction={{ base: 'column-reverse', sm: 'row' }} gap="3" justify="flex-end">
          {onCancel !== undefined ? (
            <Button disabled={isSubmitting} onClick={onCancel} type="button" variant="outline">
              Cancelar
            </Button>
          ) : null}
          <Button colorPalette="teal" loading={isSubmitting} loadingText="Salvando…" type="submit">
            {list === undefined ? <Plus aria-hidden="true" /> : <Check aria-hidden="true" />}
            {list === undefined ? 'Criar lista' : 'Salvar alterações'}
          </Button>
        </Flex>
      </form>
    </Stack>
  );
}

export function CreateListPage() {
  const navigate = useNavigate();
  return (
    <Stack gap="6" maxW="3xl" mx="auto">
      <Stack gap="1">
        <Text as="h1" color="app.text" fontSize={{ base: '2xl', md: '3xl' }} fontWeight="bold">
          Nova lista
        </Text>
        <Text color="app.muted">
          Escolha o tipo que melhor representa o que você quer organizar.
        </Text>
      </Stack>
      <Stack
        bg="app.surface"
        borderColor="app.border"
        borderRadius="panel"
        borderWidth="1px"
        p={{ base: '4', md: '7' }}
      >
        <ListForm
          onCancel={() => void navigate(-1)}
          onSaved={(listId) => void navigate(`/app/lists/${listId}`, { replace: true })}
        />
      </Stack>
    </Stack>
  );
}
