import type { CatalogItem, Category, ListItem, ListRole, ListType } from '@/shared/types';
import { hasListPermission } from '@/features/sharing/domain';
import { getListTypeCapabilities } from '@/features/lists/domain';
import {
  categoryInputSchema,
  listItemInputSchema,
  personalTagInputSchema,
  unitInputSchema,
  type CatalogItemInput,
} from '@/shared/validation';
import { entityIdSchema } from '@/shared/validation/primitives';
import type { PersonalCatalogRepository } from '@/features/catalog/application';
import { createPersonalCatalogItem } from '@/features/catalog/application';

import {
  createLineageProductKey,
  editableFieldsFromItem,
  snapshotCatalogItem,
  toEditableFields,
  type ListItemEditableFields,
  type ListItemDraftValues,
  type NewListItemContent,
} from '../domain';
import type {
  ItemCategoryMigrationProgress,
  ItemReferenceRepository,
  ListItemMutationCommand,
  ListItemRepository,
  ListItemSummarySnapshot,
  ReorderItemPosition,
} from './itemRepository';

export class ItemPermissionError extends Error {
  constructor(message = 'Você não tem permissão para alterar os itens desta lista.') {
    super(message);
    this.name = 'ItemPermissionError';
  }
}

export class DeletedItemMutationError extends Error {
  constructor() {
    super('Restaure o item antes de alterá-lo.');
    this.name = 'DeletedItemMutationError';
  }
}

function assertPermission(
  role: ListRole,
  permission: 'item:create' | 'item:update' | 'item:complete' | 'item:delete',
) {
  if (!hasListPermission(role, permission)) throw new ItemPermissionError();
}

function identifiers(actorUid: string, listId: string) {
  return {
    actorUid: entityIdSchema.parse(actorUid),
    listId: entityIdSchema.parse(listId),
  };
}

function mutationCommand(
  actorUid: string,
  listId: string,
  item: ListItem,
): ListItemMutationCommand {
  const parsed = identifiers(actorUid, listId);
  if (item.listId !== parsed.listId) throw new Error('O item não pertence a esta lista.');
  return {
    ...parsed,
    itemId: entityIdSchema.parse(item.id),
    itemNameSnapshot: item.name,
    previousSummary: listItemSummarySnapshot(item),
  };
}

export function listItemSummarySnapshot(
  item: Pick<
    ListItem,
    'completed' | 'deletedAt' | 'estimatedTotalPriceCents' | 'paidTotalPriceCents'
  >,
): ListItemSummarySnapshot {
  return {
    completed: item.completed,
    deleted: item.deletedAt != null,
    estimatedTotalCents: item.estimatedTotalPriceCents ?? 0,
    paidTotalCents: item.paidTotalPriceCents ?? 0,
  };
}

function assertMutable(item: ListItem): void {
  if (item.deletedAt != null) throw new DeletedItemMutationError();
}

export function restrictFieldsToCapabilities(
  listType: ListType,
  fields: ListItemEditableFields,
): ListItemEditableFields {
  const capabilities = getListTypeCapabilities(listType);
  return {
    ...fields,
    priority: capabilities.supportsPriority ? fields.priority : null,
    links: capabilities.supportsLinks ? fields.links : [],
    estimatedUnitPriceCents: capabilities.supportsPrices ? fields.estimatedUnitPriceCents : null,
    estimatedTotalPriceCents: capabilities.supportsPrices ? fields.estimatedTotalPriceCents : null,
    paidUnitPriceCents: capabilities.supportsPrices ? fields.paidUnitPriceCents : null,
    paidTotalPriceCents: capabilities.supportsPrices ? fields.paidTotalPriceCents : null,
    storeOverrideId: capabilities.supportsStores ? fields.storeOverrideId : null,
    storeNameSnapshot: capabilities.supportsStores ? fields.storeNameSnapshot : null,
    targetPerson: capabilities.supportsTargetPerson ? fields.targetPerson : null,
    recurring: capabilities.supportsRecurrence ? fields.recurring : null,
    wishlistStatus: capabilities.supportsWishlistStatus ? fields.wishlistStatus : null,
  };
}

export async function addCatalogItemToList(
  repository: ListItemRepository,
  input: {
    readonly actorUid: string;
    readonly listId: string;
    readonly role: ListRole;
    readonly item: CatalogItem;
    readonly categories: readonly Category[];
    readonly sortOrder: number;
  },
): Promise<ListItem> {
  assertPermission(input.role, 'item:create');
  if (input.item.archived || input.item.deletedAt != null) {
    throw new Error('Este item do catálogo não está disponível para adição.');
  }
  const parsed = identifiers(input.actorUid, input.listId);
  const categoryName =
    input.categories.find((category) => category.id === input.item.categoryId)?.name ?? null;
  const content = snapshotCatalogItem(input.item, {
    actorUid: parsed.actorUid,
    categoryName,
    sortOrder: input.sortOrder,
  });
  return repository.createItem({ ...parsed, content });
}

export async function addStandaloneItemToList(
  repository: ListItemRepository,
  input: {
    readonly actorUid: string;
    readonly listId: string;
    readonly listType: ListType;
    readonly role: ListRole;
    readonly values: ListItemDraftValues;
    readonly lineageId: string;
  },
): Promise<ListItem> {
  assertPermission(input.role, 'item:create');
  const parsed = identifiers(input.actorUid, input.listId);
  const editable = restrictFieldsToCapabilities(
    input.listType,
    toEditableFields(listItemInputSchema.parse(input.values)),
  );
  const content: NewListItemContent = {
    ...editable,
    productKey: createLineageProductKey(input.lineageId),
    catalogSource: null,
    catalogItemId: null,
  };
  return repository.createItem({ ...parsed, content });
}

export async function createPersonalCatalogAndAddToList(
  repositories: {
    readonly items: ListItemRepository;
    readonly personalCatalog: PersonalCatalogRepository;
  },
  input: {
    readonly actorUid: string;
    readonly listId: string;
    readonly role: ListRole;
    readonly catalogValues: CatalogItemInput;
    readonly categories: readonly Category[];
    readonly sortOrder: number;
  },
): Promise<{ readonly catalogItem: CatalogItem; readonly listItem: ListItem }> {
  assertPermission(input.role, 'item:create');
  const catalogItem = await createPersonalCatalogItem(
    repositories.personalCatalog,
    input.actorUid,
    input.catalogValues,
  );
  const listItem = await addCatalogItemToList(repositories.items, {
    actorUid: input.actorUid,
    listId: input.listId,
    role: input.role,
    item: catalogItem,
    categories: input.categories,
    sortOrder: input.sortOrder,
  });
  return { catalogItem, listItem };
}

export async function updateListItemDetails(
  repository: ListItemRepository,
  input: {
    readonly actorUid: string;
    readonly listId: string;
    readonly listType: ListType;
    readonly role: ListRole;
    readonly item: ListItem;
    readonly values: ListItemDraftValues;
  },
): Promise<void> {
  assertPermission(input.role, 'item:update');
  assertMutable(input.item);
  const command = mutationCommand(input.actorUid, input.listId, input.item);
  const changes = restrictFieldsToCapabilities(
    input.listType,
    toEditableFields(listItemInputSchema.parse(input.values)),
  );
  await repository.updateItem({ ...command, changes });
}

export async function setListItemCompleted(
  repository: ListItemRepository,
  input: {
    readonly actorUid: string;
    readonly listId: string;
    readonly role: ListRole;
    readonly item: ListItem;
    readonly completed: boolean;
  },
): Promise<void> {
  assertPermission(input.role, 'item:complete');
  assertMutable(input.item);
  if (input.item.completed === input.completed) return;
  await repository.setCompletion({
    ...mutationCommand(input.actorUid, input.listId, input.item),
    completed: input.completed,
  });
}

export async function softDeleteListItem(
  repository: ListItemRepository,
  actorUid: string,
  listId: string,
  role: ListRole,
  item: ListItem,
): Promise<void> {
  assertPermission(role, 'item:delete');
  assertMutable(item);
  await repository.softDeleteItem(mutationCommand(actorUid, listId, item));
}

export async function restoreListItem(
  repository: ListItemRepository,
  actorUid: string,
  listId: string,
  role: ListRole,
  item: ListItem,
): Promise<void> {
  assertPermission(role, 'item:delete');
  await repository.restoreItem(mutationCommand(actorUid, listId, item));
}

export async function purgeListItem(
  repository: ListItemRepository,
  actorUid: string,
  listId: string,
  role: ListRole,
  item: ListItem,
): Promise<void> {
  if (role !== 'owner') {
    throw new ItemPermissionError('Somente o proprietário pode excluir um item permanentemente.');
  }
  if (item.deletedAt == null) throw new Error('Remova o item antes da exclusão permanente.');
  await repository.purgeItem(mutationCommand(actorUid, listId, item));
}

export function buildReorderPositions(
  orderedItemIds: readonly string[],
): readonly ReorderItemPosition[] {
  const uniqueIds = new Set(orderedItemIds.map((itemId) => entityIdSchema.parse(itemId)));
  if (uniqueIds.size !== orderedItemIds.length) {
    throw new Error('A ordenação contém itens duplicados.');
  }
  return [...uniqueIds].map((itemId, index) => ({ itemId, sortOrder: (index + 1) * 1_024 }));
}

export async function reorderListItems(
  repository: ListItemRepository,
  input: {
    readonly actorUid: string;
    readonly listId: string;
    readonly role: ListRole;
    readonly orderedItemIds: readonly string[];
  },
): Promise<void> {
  assertPermission(input.role, 'item:update');
  await repository.reorderItems({
    ...identifiers(input.actorUid, input.listId),
    positions: buildReorderPositions(input.orderedItemIds),
  });
}

export async function createPersonalUnit(
  repository: ItemReferenceRepository,
  actorUid: string,
  input: { readonly name: string; readonly abbreviation: string },
) {
  const values = unitInputSchema.parse(input);
  return repository.createUnit({ actorUid: entityIdSchema.parse(actorUid), ...values });
}

export async function createPersonalItemCategory(
  repository: ItemReferenceRepository,
  actorUid: string,
  name: string,
): Promise<Category> {
  const values = categoryInputSchema.parse({ kind: 'item', name });
  return repository.createItemCategory({
    actorUid: entityIdSchema.parse(actorUid),
    name: values.name,
  });
}

function assertOwnedItemCategory(actorUid: string, category: Category) {
  const parsedActorUid = entityIdSchema.parse(actorUid);
  if (
    category.source !== 'personal' ||
    category.kind !== 'item' ||
    category.ownerUid !== parsedActorUid
  ) {
    throw new ItemPermissionError('Somente suas categorias pessoais de itens podem ser alteradas.');
  }
  return {
    actorUid: parsedActorUid,
    categoryId: entityIdSchema.parse(category.id),
  };
}

export async function updatePersonalItemCategory(
  repository: ItemReferenceRepository,
  actorUid: string,
  category: Category,
  input: { readonly name: string; readonly archived?: boolean; readonly sortOrder?: number },
): Promise<void> {
  const values = categoryInputSchema.parse({
    kind: 'item',
    name: input.name,
    sortOrder: input.sortOrder,
  });
  await repository.updateItemCategory({
    ...assertOwnedItemCategory(actorUid, category),
    name: values.name,
    archived: input.archived,
    sortOrder: values.sortOrder,
  });
}

export async function reorderPersonalItemCategories(
  repository: ItemReferenceRepository,
  actorUid: string,
  orderedCategories: readonly Category[],
): Promise<void> {
  const identifiers = orderedCategories.map((category) =>
    assertOwnedItemCategory(actorUid, category),
  );
  const categoryIds = identifiers.map(({ categoryId }) => categoryId);
  if (new Set(categoryIds).size !== categoryIds.length) {
    throw new Error('A ordem das categorias contém identificadores repetidos.');
  }
  await repository.reorderItemCategories({
    actorUid: entityIdSchema.parse(actorUid),
    orderedCategoryIds: categoryIds,
  });
}

export async function removePersonalItemCategory(
  repository: ItemReferenceRepository,
  actorUid: string,
  category: Category,
  replacement: Category | null,
  onProgress?: (progress: ItemCategoryMigrationProgress) => void,
): Promise<void> {
  const source = assertOwnedItemCategory(actorUid, category);
  const replacementId =
    replacement === null ? null : assertOwnedItemCategory(actorUid, replacement).categoryId;
  if (source.categoryId === replacementId) {
    throw new Error('A categoria de destino deve ser diferente da categoria removida.');
  }
  if (replacement?.archived || replacement?.deletedAt != null) {
    throw new Error('Escolha uma categoria de destino ativa.');
  }
  await repository.removeItemCategory(
    { ...source, replacementCategoryId: replacementId },
    onProgress,
  );
}

export async function createPersonalTag(
  repository: ItemReferenceRepository,
  actorUid: string,
  name: string,
) {
  const values = personalTagInputSchema.parse({ name });
  return repository.createTag({ actorUid: entityIdSchema.parse(actorUid), ...values });
}

function assertOwnedUnit(
  actorUid: string,
  unit: { readonly id: string; readonly ownerUid?: string },
) {
  const parsedActorUid = entityIdSchema.parse(actorUid);
  if (unit.ownerUid !== parsedActorUid) {
    throw new ItemPermissionError('Somente suas unidades pessoais podem ser alteradas.');
  }
  return { actorUid: parsedActorUid, unitId: entityIdSchema.parse(unit.id) };
}

function assertOwnedTag(actorUid: string, tag: { readonly id: string; readonly ownerUid: string }) {
  const parsedActorUid = entityIdSchema.parse(actorUid);
  if (tag.ownerUid !== parsedActorUid) {
    throw new ItemPermissionError('Somente suas tags pessoais podem ser alteradas.');
  }
  return { actorUid: parsedActorUid, tagId: entityIdSchema.parse(tag.id) };
}

export async function updatePersonalUnit(
  repository: ItemReferenceRepository,
  actorUid: string,
  unit: { readonly id: string; readonly ownerUid?: string },
  input: { readonly name: string; readonly abbreviation: string },
) {
  const values = unitInputSchema.parse(input);
  await repository.updateUnit({ ...assertOwnedUnit(actorUid, unit), ...values });
}

export async function setPersonalUnitArchived(
  repository: ItemReferenceRepository,
  actorUid: string,
  unit: { readonly id: string; readonly ownerUid?: string },
  archived: boolean,
) {
  await repository.setUnitArchived({ ...assertOwnedUnit(actorUid, unit), archived });
}

export async function softDeletePersonalUnit(
  repository: ItemReferenceRepository,
  actorUid: string,
  unit: { readonly id: string; readonly ownerUid?: string },
) {
  await repository.softDeleteUnit(assertOwnedUnit(actorUid, unit));
}

export async function restorePersonalUnit(
  repository: ItemReferenceRepository,
  actorUid: string,
  unit: { readonly id: string; readonly ownerUid?: string },
) {
  await repository.restoreUnit(assertOwnedUnit(actorUid, unit));
}

export async function updatePersonalTag(
  repository: ItemReferenceRepository,
  actorUid: string,
  tag: { readonly id: string; readonly ownerUid: string },
  name: string,
) {
  const values = personalTagInputSchema.parse({ name });
  await repository.updateTag({ ...assertOwnedTag(actorUid, tag), ...values });
}

export async function setPersonalTagArchived(
  repository: ItemReferenceRepository,
  actorUid: string,
  tag: { readonly id: string; readonly ownerUid: string },
  archived: boolean,
) {
  await repository.setTagArchived({ ...assertOwnedTag(actorUid, tag), archived });
}

export async function softDeletePersonalTag(
  repository: ItemReferenceRepository,
  actorUid: string,
  tag: { readonly id: string; readonly ownerUid: string },
) {
  await repository.softDeleteTag(assertOwnedTag(actorUid, tag));
}

export async function restorePersonalTag(
  repository: ItemReferenceRepository,
  actorUid: string,
  tag: { readonly id: string; readonly ownerUid: string },
) {
  await repository.restoreTag(assertOwnedTag(actorUid, tag));
}

export function itemValuesForEditing(item: ListItem): ListItemDraftValues {
  const fields = editableFieldsFromItem(item);
  return {
    ...fields,
    links: [...fields.links],
    tags: [...fields.tags],
  };
}

// Retained as a schema-level assertion for adapters that accept category editors.
export function validateItemCategoryName(name: string): string {
  return categoryInputSchema.parse({ kind: 'item', name }).name;
}
