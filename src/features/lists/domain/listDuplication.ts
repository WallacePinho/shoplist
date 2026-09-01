import type {
  AppList,
  CatalogSource,
  CompletedItemsBehavior,
  ItemLink,
  ListItem,
  Priority,
  RecurrenceConfig,
  SortMode,
  UnitReference,
  WishlistStatus,
} from '@/shared/types';
import { buildSearchIndex, normalizeSearchText } from '@/shared/utils';

const PORTUGUESE_MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

export type DuplicateListItemSource = ListItem;

export interface DuplicatedListItemDraft {
  readonly sourceItemId: string;
  readonly productKey: string;
  readonly catalogSource?: CatalogSource | null;
  readonly catalogItemId?: string | null;
  readonly name: string;
  readonly normalizedName: string;
  readonly categoryId?: string | null;
  readonly categoryNameSnapshot?: string | null;
  readonly quantity?: number | null;
  readonly unit?: UnitReference | null;
  readonly notes?: string | null;
  readonly priority?: Priority | null;
  readonly tags?: readonly string[];
  readonly estimatedUnitPriceCents?: number | null;
  readonly estimatedTotalPriceCents?: number | null;
  readonly targetPerson?: string | null;
  readonly links?: readonly ItemLink[];
  readonly recurring?: RecurrenceConfig | null;
  readonly wishlistStatus?: WishlistStatus | null;
  readonly sortOrder?: number;
  readonly completed: false;
}

export interface DuplicatedListMetadataDraft {
  readonly name: string;
  readonly normalizedName: string;
  readonly searchTokens: readonly string[];
  readonly searchPrefixes: readonly string[];
  readonly description?: string | null;
  readonly type: AppList['type'];
  readonly categoryId?: string | null;
  readonly categoryNameSnapshot?: string | null;
  readonly ownerUid: string;
  readonly status: 'active';
  readonly budgetCents?: number | null;
  readonly sortMode: SortMode;
  readonly completedItemsBehavior?: CompletedItemsBehavior;
  readonly activePurchaseSessionId: null;
  readonly deletedAt: null;
  readonly createdBy: string;
  readonly updatedBy: string;
}

export type DuplicateSelectionMode = 'all' | 'recurring' | 'none';

export interface DuplicationRequestIdentity {
  readonly actorUid: string;
  readonly sourceListId: string;
  readonly newName: string;
  readonly selectedItemIds: readonly string[];
  readonly copyMembers: boolean;
}

export function createDuplicationOperationId(): string {
  if (globalThis.crypto?.randomUUID === undefined) {
    throw new Error('Web Crypto não está disponível para iniciar a duplicação.');
  }
  return globalThis.crypto.randomUUID();
}

export async function createDuplicationRequestHash(
  request: DuplicationRequestIdentity,
): Promise<string> {
  if (globalThis.crypto?.subtle === undefined) {
    throw new Error('Web Crypto não está disponível para validar a duplicação.');
  }
  const canonical = JSON.stringify({
    version: 1,
    actorUid: request.actorUid,
    sourceListId: request.sourceListId,
    newName: request.newName.trim(),
    selectedItemIds: [...new Set(request.selectedItemIds)].sort(),
    copyMembers: request.copyMembers,
  });
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(canonical),
  );
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function suggestDuplicatedListName(sourceName: string): string {
  const trimmedName = sourceName.trim();
  const lowerName = trimmedName.toLocaleLowerCase('pt-BR');

  for (const [monthIndex, month] of PORTUGUESE_MONTHS.entries()) {
    const suffixExpression = new RegExp(`\\b${month}\\s+(\\d{4})$`, 'iu');
    const match = suffixExpression.exec(lowerName);
    if (match?.index === undefined || match[1] === undefined) continue;

    const year = Number(match[1]);
    const nextMonthIndex = (monthIndex + 1) % PORTUGUESE_MONTHS.length;
    const nextYear = nextMonthIndex === 0 ? year + 1 : year;
    const prefix = trimmedName.slice(0, match.index);
    const nextMonth = PORTUGUESE_MONTHS[nextMonthIndex];
    if (nextMonth === undefined) break;

    return `${prefix}${nextMonth[0]?.toLocaleUpperCase('pt-BR') ?? ''}${nextMonth.slice(1)} ${nextYear}`;
  }

  return `${trimmedName} (cópia)`;
}

export function selectDuplicateItemIds(
  items: readonly DuplicateListItemSource[],
  mode: DuplicateSelectionMode,
): string[] {
  if (mode === 'none') return [];
  if (mode === 'recurring') {
    return items
      .filter((item) => item.deletedAt == null && item.recurring != null)
      .map((item) => item.id);
  }
  return items.filter((item) => item.deletedAt == null).map((item) => item.id);
}

export function createInitialDuplicateSelection(
  items: readonly DuplicateListItemSource[],
): string[] {
  const recurringIds = selectDuplicateItemIds(items, 'recurring');
  return recurringIds.length > 0 ? recurringIds : selectDuplicateItemIds(items, 'all');
}

/** Creates the new private aggregate metadata before timestamps are assigned. */
export function prepareDuplicatedListMetadata(
  source: AppList,
  newName: string,
  actorUid: string,
): DuplicatedListMetadataDraft {
  const trimmedName = newName.trim();
  const searchIndex = buildSearchIndex(trimmedName);
  return {
    name: trimmedName,
    normalizedName: searchIndex.normalizedText,
    searchTokens: searchIndex.tokens,
    searchPrefixes: searchIndex.prefixes,
    description: source.description,
    type: source.type,
    categoryId: source.categoryId,
    categoryNameSnapshot: source.categoryNameSnapshot,
    ownerUid: actorUid,
    status: 'active',
    budgetCents: source.budgetCents,
    sortMode: source.sortMode,
    completedItemsBehavior: source.completedItemsBehavior,
    activePurchaseSessionId: null,
    deletedAt: null,
    createdBy: actorUid,
    updatedBy: actorUid,
  };
}

/**
 * Produces the immutable snapshot copied to a new list. Purchase state and
 * store overrides deliberately do not appear in the return type.
 */
export function prepareDuplicatedItem(item: DuplicateListItemSource): DuplicatedListItemDraft {
  return {
    sourceItemId: item.id,
    productKey: item.productKey,
    catalogSource: item.catalogSource,
    catalogItemId: item.catalogItemId,
    name: item.name,
    normalizedName: normalizeSearchText(item.name),
    categoryId: item.categoryId,
    categoryNameSnapshot: item.categoryNameSnapshot,
    quantity: item.quantity,
    unit: item.unit == null ? item.unit : { ...item.unit },
    notes: item.notes,
    priority: item.priority,
    tags: item.tags === undefined ? undefined : [...item.tags],
    estimatedUnitPriceCents: item.estimatedUnitPriceCents,
    estimatedTotalPriceCents: item.estimatedTotalPriceCents,
    targetPerson: item.targetPerson,
    links: item.links === undefined ? undefined : item.links.map((link) => ({ ...link })),
    recurring: item.recurring == null ? item.recurring : { ...item.recurring },
    wishlistStatus: item.wishlistStatus,
    sortOrder: item.sortOrder,
    completed: false,
  };
}

export function prepareSelectedDuplicatedItems(
  items: readonly DuplicateListItemSource[],
  selectedItemIds: readonly string[],
): DuplicatedListItemDraft[] {
  const selection = new Set(selectedItemIds);
  return items
    .filter((item) => item.deletedAt == null && selection.has(item.id))
    .map(prepareDuplicatedItem);
}
