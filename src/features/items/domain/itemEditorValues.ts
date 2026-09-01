import type { ItemLink, ListItem } from '@/shared/types';
import {
  calculateTotalPriceCents,
  formatCurrency,
  formatQuantity,
  parseCurrency,
  parseQuantity,
} from '@/shared/utils';
import { listItemInputSchema } from '@/shared/validation';

import type { ListItemDraftValues } from './itemDraft';
import type { ItemReferenceData } from './itemTypes';
import { getSelectableUnits } from './itemReferenceData';

export interface ItemEditorLinkValue {
  readonly id: string;
  readonly label: string;
  readonly url: string;
}

export interface ItemEditorValues {
  readonly name: string;
  readonly quantity: string;
  readonly unitKey: string;
  readonly categoryId: string;
  readonly notes: string;
  readonly priority: string;
  readonly tags: string;
  readonly estimatedUnitPrice: string;
  readonly estimatedTotalPrice: string;
  readonly paidUnitPrice: string;
  readonly paidTotalPrice: string;
  readonly storeOverrideId: string;
  readonly storeNameSnapshot: string;
  readonly targetPerson: string;
  readonly links: readonly ItemEditorLinkValue[];
  readonly recurrenceType: string;
  readonly recurrenceInterval: string;
  readonly wishlistStatus: string;
  readonly sortOrder: number;
}

export class ItemEditorValidationError extends Error {
  constructor(
    message: string,
    readonly field: keyof ItemEditorValues,
  ) {
    super(message);
    this.name = 'ItemEditorValidationError';
  }
}

function optionalQuantity(value: string): number | null {
  if (value.trim().length === 0) return null;
  const parsed = parseQuantity(value);
  if (parsed === null || parsed <= 0 || parsed > 1_000_000) {
    throw new ItemEditorValidationError(
      'Informe uma quantidade válida maior que zero.',
      'quantity',
    );
  }
  return parsed;
}

function optionalCurrency(value: string, field: keyof ItemEditorValues): number | null {
  if (value.trim().length === 0) return null;
  const parsed = parseCurrency(value);
  if (parsed === null || parsed < 0) {
    throw new ItemEditorValidationError('Informe um valor monetário válido.', field);
  }
  return parsed;
}

function optionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function splitTags(value: string): readonly string[] {
  const tags = new Map<string, string>();
  for (const rawTag of value.split(/[,;]/)) {
    const tag = rawTag.trim().replace(/\s+/g, ' ');
    const key = tag.toLocaleLowerCase('pt-BR');
    if (tag.length > 0 && !tags.has(key)) tags.set(key, tag);
  }
  return [...tags.values()];
}

function findUnitKey(item: ListItem, referenceData: ItemReferenceData): string {
  if (item.unit == null) return '';
  const options = getSelectableUnits(referenceData.personalUnits);
  return (
    options.find(
      ({ reference }) =>
        (item.unit?.id != null && reference.id === item.unit.id) ||
        (reference.name === item.unit?.name && reference.abbreviation === item.unit.abbreviation),
    )?.key ?? ''
  );
}

export function createItemEditorValues(
  item: ListItem,
  referenceData: ItemReferenceData,
): ItemEditorValues {
  return {
    name: item.name,
    quantity: item.quantity == null ? '' : formatQuantity(item.quantity),
    unitKey: findUnitKey(item, referenceData),
    categoryId: item.categoryId ?? '',
    notes: item.notes ?? '',
    priority: item.priority ?? '',
    tags: (item.tags ?? []).join(', '),
    estimatedUnitPrice:
      item.estimatedUnitPriceCents == null ? '' : formatCurrency(item.estimatedUnitPriceCents),
    estimatedTotalPrice:
      item.estimatedTotalPriceCents == null ? '' : formatCurrency(item.estimatedTotalPriceCents),
    paidUnitPrice: item.paidUnitPriceCents == null ? '' : formatCurrency(item.paidUnitPriceCents),
    paidTotalPrice:
      item.paidTotalPriceCents == null ? '' : formatCurrency(item.paidTotalPriceCents),
    storeOverrideId: item.storeOverrideId ?? '',
    storeNameSnapshot: item.storeNameSnapshot ?? '',
    targetPerson: item.targetPerson ?? '',
    links: (item.links ?? []).map((link) => ({
      id: link.id,
      label: link.label ?? '',
      url: link.url,
    })),
    recurrenceType: item.recurring?.type ?? '',
    recurrenceInterval: item.recurring == null ? '1' : String(item.recurring.interval),
    wishlistStatus: item.wishlistStatus ?? '',
    sortOrder: item.sortOrder ?? 0,
  };
}

export function parseItemEditorValues(
  values: ItemEditorValues,
  referenceData: ItemReferenceData,
): ListItemDraftValues {
  const quantity = optionalQuantity(values.quantity);
  const estimatedUnitPriceCents = optionalCurrency(values.estimatedUnitPrice, 'estimatedUnitPrice');
  const explicitEstimatedTotal = optionalCurrency(
    values.estimatedTotalPrice,
    'estimatedTotalPrice',
  );
  const paidUnitPriceCents = optionalCurrency(values.paidUnitPrice, 'paidUnitPrice');
  const explicitPaidTotal = optionalCurrency(values.paidTotalPrice, 'paidTotalPrice');
  const unit =
    getSelectableUnits(referenceData.personalUnits).find(({ key }) => key === values.unitKey)
      ?.reference ?? null;
  const category = referenceData.categories.find((candidate) => candidate.id === values.categoryId);
  const interval = Number(values.recurrenceInterval);
  if (values.recurrenceType.length > 0 && (!Number.isSafeInteger(interval) || interval < 1)) {
    throw new ItemEditorValidationError(
      'O intervalo de recorrência deve ser um inteiro maior que zero.',
      'recurrenceInterval',
    );
  }
  const links: ItemLink[] = values.links
    .filter((link) => link.url.trim().length > 0 || link.label.trim().length > 0)
    .map((link) => ({
      id: link.id,
      label: optionalText(link.label),
      url: link.url.trim(),
    }));

  const parsed = listItemInputSchema.safeParse({
    name: values.name,
    categoryId: category?.id ?? null,
    categoryNameSnapshot: category?.name ?? null,
    quantity,
    unit,
    notes: optionalText(values.notes),
    priority: optionalText(values.priority),
    tags: splitTags(values.tags),
    estimatedUnitPriceCents,
    estimatedTotalPriceCents:
      explicitEstimatedTotal ??
      (estimatedUnitPriceCents === null
        ? null
        : calculateTotalPriceCents(estimatedUnitPriceCents, quantity ?? 1)),
    paidUnitPriceCents,
    paidTotalPriceCents:
      explicitPaidTotal ??
      (paidUnitPriceCents === null
        ? null
        : calculateTotalPriceCents(paidUnitPriceCents, quantity ?? 1)),
    storeOverrideId: optionalText(values.storeOverrideId),
    storeNameSnapshot: optionalText(values.storeNameSnapshot),
    targetPerson: optionalText(values.targetPerson),
    links,
    recurring:
      values.recurrenceType === 'weekly' || values.recurrenceType === 'monthly'
        ? { type: values.recurrenceType, interval }
        : null,
    wishlistStatus: optionalText(values.wishlistStatus),
    sortOrder: values.sortOrder,
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path[0];
    const field =
      typeof path === 'string' && path in values ? (path as keyof ItemEditorValues) : 'name';
    throw new ItemEditorValidationError(issue?.message ?? 'Revise os dados do item.', field);
  }
  return parsed.data;
}
