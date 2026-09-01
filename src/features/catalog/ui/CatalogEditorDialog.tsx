import {
  Button,
  Checkbox,
  CloseButton,
  Dialog,
  Field,
  Flex,
  Input,
  NativeSelect,
  Portal,
  Stack,
  Text,
} from '@chakra-ui/react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import type { CatalogItem, UnitReference } from '@/shared/types';
import { mapErrorToMessage, normalizeSearchText } from '@/shared/utils';
import { nameSchema } from '@/shared/validation/primitives';

import {
  createPersonalCatalogItem,
  createPersonalCatalogItemFromGlobal,
  updatePersonalCatalogItem,
} from '../application';
import { STANDARD_CATALOG_UNITS, type CatalogReferenceData } from '../domain';
import { useCatalogFeature } from './CatalogFeatureContext';

const catalogEditorSchema = z
  .object({
    name: nameSchema,
    categoryId: z.string(),
    unitOption: z.string(),
    customUnitName: z.string().trim().max(120, 'Use no máximo 120 caracteres.'),
    customUnitAbbreviation: z.string().trim().max(20, 'Use no máximo 20 caracteres.'),
    aliases: z.string().max(3_600, 'A lista de aliases é muito longa.'),
    tags: z.string().max(3_600, 'A lista de tags é muito longa.'),
    favorite: z.boolean(),
  })
  .superRefine((values, context) => {
    if (values.unitOption !== 'custom') return;
    if (values.customUnitName.length === 0) {
      context.addIssue({
        code: 'custom',
        message: 'Informe o nome da unidade.',
        path: ['customUnitName'],
      });
    }
    if (values.customUnitAbbreviation.length === 0) {
      context.addIssue({
        code: 'custom',
        message: 'Informe a abreviação.',
        path: ['customUnitAbbreviation'],
      });
    }
  });

type CatalogEditorValues = z.infer<typeof catalogEditorSchema>;

export type CatalogEditorMode =
  | { readonly kind: 'create' }
  | { readonly kind: 'copy'; readonly source: CatalogItem }
  | { readonly kind: 'edit'; readonly item: CatalogItem };

export interface CatalogEditorDialogProps {
  readonly mode: CatalogEditorMode;
  readonly referenceData: CatalogReferenceData;
  readonly onClose: () => void;
  readonly onSaved: (itemId: string) => void;
}

interface UnitOption {
  readonly key: string;
  readonly label: string;
  readonly unit: UnitReference;
}

function unitIdentity(unit: UnitReference): string {
  return `${normalizeSearchText(unit.name)}:${normalizeSearchText(unit.abbreviation)}`;
}

function buildUnitOptions(referenceData: CatalogReferenceData): readonly UnitOption[] {
  const units = new Map<string, UnitOption>();
  STANDARD_CATALOG_UNITS.forEach((unit, index) => {
    units.set(unitIdentity(unit), {
      key: `standard:${index}`,
      label: `${unit.name} (${unit.abbreviation})`,
      unit,
    });
  });
  referenceData.personalUnits
    .filter((unit) => !unit.archived && unit.deletedAt == null)
    .forEach((unit) => {
      const reference = { id: unit.id, name: unit.name, abbreviation: unit.abbreviation };
      const identity = unitIdentity(reference);
      if (!units.has(identity)) {
        units.set(identity, {
          key: `personal:${unit.id}`,
          label: `${unit.name} (${unit.abbreviation}) · personalizada`,
          unit: reference,
        });
      }
    });
  return [...units.values()];
}

function sourceItem(mode: CatalogEditorMode): CatalogItem | undefined {
  if (mode.kind === 'copy') return mode.source;
  if (mode.kind === 'edit') return mode.item;
  return undefined;
}

function defaultsFor(
  mode: CatalogEditorMode,
  unitOptions: readonly UnitOption[],
): CatalogEditorValues {
  const item = sourceItem(mode);
  const unit = item?.defaultUnit ?? null;
  const matchingUnit =
    unit === null
      ? undefined
      : unitOptions.find((entry) => unitIdentity(entry.unit) === unitIdentity(unit));

  return {
    name: item?.name ?? '',
    categoryId: item?.categoryId ?? '',
    unitOption: unit === null ? '' : (matchingUnit?.key ?? 'custom'),
    customUnitName: matchingUnit === undefined ? (unit?.name ?? '') : '',
    customUnitAbbreviation: matchingUnit === undefined ? (unit?.abbreviation ?? '') : '',
    aliases: (item?.aliases ?? []).join(', '),
    tags: (item?.tags ?? []).join(', '),
    favorite: mode.kind === 'edit' ? (mode.item.favorite ?? false) : false,
  };
}

function splitValues(value: string): string[] {
  return value
    .split(/[,;\n]/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

function dialogCopy(mode: CatalogEditorMode): {
  title: string;
  description: string;
  action: string;
} {
  if (mode.kind === 'edit') {
    return {
      title: 'Editar item pessoal',
      description: 'As alterações não mudam itens já adicionados às listas.',
      action: 'Salvar alterações',
    };
  }
  if (mode.kind === 'copy') {
    return {
      title: 'Criar baseado no catálogo global',
      description: `Personalize “${mode.source.name}”. A origem global continuará inalterada.`,
      action: 'Criar no meu catálogo',
    };
  }
  return {
    title: 'Novo item pessoal',
    description: 'Crie uma referência reutilizável somente para a sua conta.',
    action: 'Criar item',
  };
}

export function CatalogEditorDialog({
  mode,
  onClose,
  onSaved,
  referenceData,
}: CatalogEditorDialogProps) {
  const { actorUid, personalRepository } = useCatalogFeature();
  const unitOptions = useMemo(() => buildUnitOptions(referenceData), [referenceData]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const {
    control,
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
    reset,
    setValue,
  } = useForm<CatalogEditorValues>({
    defaultValues: defaultsFor(mode, unitOptions),
    resolver: zodResolver(catalogEditorSchema),
  });
  const unitOption = useWatch({ control, name: 'unitOption' });
  const favorite = useWatch({ control, name: 'favorite' });
  const copy = dialogCopy(mode);

  useEffect(() => {
    reset(defaultsFor(mode, unitOptions));
  }, [mode, reset, unitOptions]);

  const submit = handleSubmit(async (values) => {
    setSubmitError(null);
    const chosenUnit = unitOptions.find((entry) => entry.key === values.unitOption)?.unit;
    const defaultUnit =
      values.unitOption.length === 0
        ? null
        : values.unitOption === 'custom'
          ? {
              name: values.customUnitName,
              abbreviation: values.customUnitAbbreviation,
            }
          : (chosenUnit ?? null);
    const input = {
      name: values.name,
      categoryId: values.categoryId.length > 0 ? values.categoryId : null,
      defaultUnit,
      aliases: splitValues(values.aliases),
      tags: splitValues(values.tags),
      favorite: values.favorite,
    };

    try {
      if (mode.kind === 'edit') {
        await updatePersonalCatalogItem(personalRepository, actorUid, mode.item, input);
        onSaved(mode.item.id);
      } else if (mode.kind === 'copy') {
        const item = await createPersonalCatalogItemFromGlobal(
          personalRepository,
          actorUid,
          mode.source,
          input,
        );
        onSaved(item.id);
      } else {
        const item = await createPersonalCatalogItem(personalRepository, actorUid, input);
        onSaved(item.id);
      }
    } catch (error: unknown) {
      setSubmitError(mapErrorToMessage(error));
    }
  });

  const categories = [...referenceData.personalCategories, ...referenceData.globalCategories]
    .filter((category) => !category.archived && category.deletedAt == null)
    .filter(
      (category, index, all) =>
        all.findIndex((candidate) => candidate.id === category.id) === index,
    )
    .sort((left, right) => left.normalizedName.localeCompare(right.normalizedName, 'pt-BR'));

  return (
    <Dialog.Root
      closeOnEscape={!isSubmitting}
      closeOnInteractOutside={!isSubmitting}
      onOpenChange={({ open }) => {
        if (!open) onClose();
      }}
      open
      role="dialog"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner p={{ base: '0', sm: '4' }}>
          <Dialog.Content
            bg="app.elevated"
            borderRadius={{ base: 'none', sm: 'floating' }}
            maxH={{ base: '100dvh', sm: '90dvh' }}
            maxW="2xl"
          >
            <Dialog.Header pr="12">
              <Dialog.Title>{copy.title}</Dialog.Title>
              <Dialog.Description color="app.muted">{copy.description}</Dialog.Description>
            </Dialog.Header>
            <Dialog.Body overflowY="auto">
              <Stack asChild gap="5">
                <form id="catalog-editor-form" noValidate onSubmit={(event) => void submit(event)}>
                  <Field.Root invalid={errors.name !== undefined} required>
                    <Field.Label>
                      Nome <Field.RequiredIndicator />
                    </Field.Label>
                    <Input autoFocus placeholder="Ex.: Café Pilão 500g" {...register('name')} />
                    <Field.ErrorText>{errors.name?.message}</Field.ErrorText>
                  </Field.Root>

                  <Field.Root>
                    <Field.Label>Categoria</Field.Label>
                    <NativeSelect.Root>
                      <NativeSelect.Field aria-label="Categoria" {...register('categoryId')}>
                        <option value="">Sem categoria</option>
                        {categories.map((category) => (
                          <option key={`${category.source}:${category.id}`} value={category.id}>
                            {category.name}
                            {category.source === 'personal' ? ' · pessoal' : ''}
                          </option>
                        ))}
                      </NativeSelect.Field>
                      <NativeSelect.Indicator />
                    </NativeSelect.Root>
                  </Field.Root>

                  <Field.Root>
                    <Field.Label>Unidade padrão</Field.Label>
                    <NativeSelect.Root>
                      <NativeSelect.Field aria-label="Unidade padrão" {...register('unitOption')}>
                        <option value="">Sem unidade padrão</option>
                        {unitOptions.map((option) => (
                          <option key={option.key} value={option.key}>
                            {option.label}
                          </option>
                        ))}
                        <option value="custom">Outra unidade…</option>
                      </NativeSelect.Field>
                      <NativeSelect.Indicator />
                    </NativeSelect.Root>
                  </Field.Root>

                  {unitOption === 'custom' ? (
                    <Flex direction={{ base: 'column', sm: 'row' }} gap="3">
                      <Field.Root flex="1" invalid={errors.customUnitName !== undefined} required>
                        <Field.Label>Nome da unidade</Field.Label>
                        <Input placeholder="Ex.: fardo" {...register('customUnitName')} />
                        <Field.ErrorText>{errors.customUnitName?.message}</Field.ErrorText>
                      </Field.Root>
                      <Field.Root
                        flex={{ base: '1', sm: '0 0 10rem' }}
                        invalid={errors.customUnitAbbreviation !== undefined}
                        required
                      >
                        <Field.Label>Abreviação</Field.Label>
                        <Input placeholder="Ex.: fd" {...register('customUnitAbbreviation')} />
                        <Field.ErrorText>{errors.customUnitAbbreviation?.message}</Field.ErrorText>
                      </Field.Root>
                    </Flex>
                  ) : null}

                  <Field.Root invalid={errors.aliases !== undefined}>
                    <Field.Label>Aliases de busca</Field.Label>
                    <Input placeholder="Ex.: massa, espaguete" {...register('aliases')} />
                    <Field.HelperText>Separe termos alternativos por vírgula.</Field.HelperText>
                    <Field.ErrorText>{errors.aliases?.message}</Field.ErrorText>
                  </Field.Root>

                  <Field.Root invalid={errors.tags !== undefined}>
                    <Field.Label>Tags</Field.Label>
                    <Input
                      list="catalog-known-tags"
                      placeholder="Ex.: café da manhã, marca preferida"
                      {...register('tags')}
                    />
                    <datalist id="catalog-known-tags">
                      {referenceData.personalTags
                        .filter((tag) => !tag.archived && tag.deletedAt == null)
                        .map((tag) => (
                          <option key={tag.id} value={tag.name} />
                        ))}
                    </datalist>
                    <Field.HelperText>
                      Tags são privadas até você adicioná-las a uma lista.
                    </Field.HelperText>
                    <Field.ErrorText>{errors.tags?.message}</Field.ErrorText>
                  </Field.Root>

                  <Checkbox.Root
                    checked={favorite}
                    onCheckedChange={({ checked }) =>
                      setValue('favorite', checked === true, { shouldDirty: true })
                    }
                  >
                    <Checkbox.HiddenInput />
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <Checkbox.Label>Adicionar aos favoritos</Checkbox.Label>
                  </Checkbox.Root>

                  {submitError !== null ? (
                    <Text color="app.danger" role="alert">
                      {submitError}
                    </Text>
                  ) : null}
                </form>
              </Stack>
            </Dialog.Body>
            <Dialog.Footer gap="3">
              <Button disabled={isSubmitting} onClick={onClose} variant="outline">
                Cancelar
              </Button>
              <Button
                colorPalette="teal"
                form="catalog-editor-form"
                loading={isSubmitting}
                loadingText="Salvando…"
                type="submit"
              >
                {copy.action}
              </Button>
            </Dialog.Footer>
            {!isSubmitting ? (
              <Dialog.CloseTrigger asChild>
                <CloseButton aria-label="Fechar editor" size="sm" />
              </Dialog.CloseTrigger>
            ) : null}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
