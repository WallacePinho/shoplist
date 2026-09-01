import type {
  CatalogItem,
  CatalogSource,
  Category,
  ItemLink,
  ListItem,
  Priority,
  RecurrenceConfig,
  UnitReference,
  WishlistStatus,
} from '@/shared/types';
import { normalizeSearchText } from '@/shared/utils';
import { listItemInputSchema } from '@/shared/validation';
import type { z } from 'zod';

/** Form/domain input before `normalizedName` is derived by the Zod transform. */
export type ListItemDraftValues = z.input<typeof listItemInputSchema>;

export interface ListItemEditableFields {
  readonly name: string;
  readonly normalizedName: string;
  readonly categoryId: string | null;
  readonly categoryNameSnapshot: string | null;
  readonly quantity: number | null;
  readonly unit: UnitReference | null;
  readonly notes: string | null;
  readonly priority: Priority | null;
  readonly tags: readonly string[];
  readonly estimatedUnitPriceCents: number | null;
  readonly estimatedTotalPriceCents: number | null;
  readonly paidUnitPriceCents: number | null;
  readonly paidTotalPriceCents: number | null;
  readonly storeOverrideId: string | null;
  readonly storeNameSnapshot: string | null;
  readonly targetPerson: string | null;
  readonly links: readonly ItemLink[];
  readonly recurring: RecurrenceConfig | null;
  readonly wishlistStatus: WishlistStatus | null;
  readonly sortOrder: number;
}

export interface NewListItemContent extends ListItemEditableFields {
  readonly productKey: string;
  readonly catalogSource: CatalogSource | null;
  readonly catalogItemId: string | null;
}

export interface CatalogItemSnapshotOptions {
  readonly actorUid: string;
  readonly categoryName?: string | null;
  readonly sortOrder: number;
}

function nullish<T>(value: T | null | undefined): T | null {
  return value ?? null;
}

function normalizeUniqueLabels(values: readonly string[] | undefined): string[] {
  const normalized = new Map<string, string>();
  for (const rawValue of values ?? []) {
    const value = rawValue.trim().replace(/\s+/g, ' ');
    const key = normalizeSearchText(value);
    if (key.length > 0 && !normalized.has(key)) normalized.set(key, value);
  }
  return [...normalized.values()];
}

export function productKeyForCatalogItem(
  item: Pick<CatalogItem, 'id' | 'source' | 'ownerUid'>,
  actorUid: string,
): string {
  if (item.source === 'global') return `global:${item.id}`;
  const ownerUid = item.ownerUid ?? actorUid;
  if (ownerUid !== actorUid) {
    throw new Error('Um item pessoal de outro usuário não pode ser adicionado à lista.');
  }
  return `personal:${ownerUid}:${item.id}`;
}

export function createLineageProductKey(identifier: string): string {
  const normalizedIdentifier = identifier.trim();
  if (normalizedIdentifier.length === 0 || normalizedIdentifier.length > 480) {
    throw new Error('Não foi possível gerar a identidade estável do item.');
  }
  return `lineage:${normalizedIdentifier}`;
}

export function categorySnapshot(
  categoryId: string | null | undefined,
  categories: readonly Category[],
): string | null {
  if (categoryId == null) return null;
  return categories.find((category) => category.id === categoryId)?.name ?? null;
}

/**
 * Creates a durable list snapshot. Personal catalog tags are deliberately not
 * copied: only tags explicitly assigned to the shared list item may leave the
 * owner's private catalog.
 */
export function snapshotCatalogItem(
  item: CatalogItem,
  options: CatalogItemSnapshotOptions,
): NewListItemContent {
  const parsed = listItemInputSchema.parse({
    catalogSource: item.source,
    catalogItemId: item.id,
    name: item.name,
    categoryId: item.categoryId ?? null,
    categoryNameSnapshot: options.categoryName ?? null,
    quantity: 1,
    unit: item.defaultUnit ?? null,
    notes: null,
    priority: null,
    tags: [],
    estimatedUnitPriceCents: null,
    estimatedTotalPriceCents: null,
    paidUnitPriceCents: null,
    paidTotalPriceCents: null,
    storeOverrideId: null,
    storeNameSnapshot: null,
    targetPerson: null,
    links: [],
    recurring: null,
    wishlistStatus: null,
    sortOrder: options.sortOrder,
  });

  return {
    ...toEditableFields(parsed),
    catalogSource: item.source,
    catalogItemId: item.id,
    productKey: productKeyForCatalogItem(item, options.actorUid),
  };
}

export function toEditableFields(input: ListItemDraftValues): ListItemEditableFields {
  const parsed = listItemInputSchema.parse(input);
  return {
    name: parsed.name,
    normalizedName: parsed.normalizedName,
    categoryId: nullish(parsed.categoryId),
    categoryNameSnapshot: nullish(parsed.categoryNameSnapshot),
    quantity: nullish(parsed.quantity),
    unit: nullish(parsed.unit),
    notes: nullish(parsed.notes),
    priority: nullish(parsed.priority),
    tags: normalizeUniqueLabels(parsed.tags),
    estimatedUnitPriceCents: nullish(parsed.estimatedUnitPriceCents),
    estimatedTotalPriceCents: nullish(parsed.estimatedTotalPriceCents),
    paidUnitPriceCents: nullish(parsed.paidUnitPriceCents),
    paidTotalPriceCents: nullish(parsed.paidTotalPriceCents),
    storeOverrideId: nullish(parsed.storeOverrideId),
    storeNameSnapshot: nullish(parsed.storeNameSnapshot),
    targetPerson: nullish(parsed.targetPerson),
    links: parsed.links ?? [],
    recurring: nullish(parsed.recurring),
    wishlistStatus: nullish(parsed.wishlistStatus),
    sortOrder: parsed.sortOrder ?? 0,
  };
}

export function editableFieldsFromItem(item: ListItem): ListItemEditableFields {
  return toEditableFields({
    name: item.name,
    categoryId: item.categoryId ?? null,
    categoryNameSnapshot: item.categoryNameSnapshot ?? null,
    quantity: item.quantity ?? null,
    unit: item.unit ?? null,
    notes: item.notes ?? null,
    priority: item.priority ?? null,
    tags: item.tags ?? [],
    estimatedUnitPriceCents: item.estimatedUnitPriceCents ?? null,
    estimatedTotalPriceCents: item.estimatedTotalPriceCents ?? null,
    paidUnitPriceCents: item.paidUnitPriceCents ?? null,
    paidTotalPriceCents: item.paidTotalPriceCents ?? null,
    storeOverrideId: item.storeOverrideId ?? null,
    storeNameSnapshot: item.storeNameSnapshot ?? null,
    targetPerson: item.targetPerson ?? null,
    links: item.links ?? [],
    recurring: item.recurring ?? null,
    wishlistStatus: item.wishlistStatus ?? null,
    sortOrder: item.sortOrder ?? 0,
  });
}
