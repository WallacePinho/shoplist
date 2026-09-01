import type { Category, ListItem, PersonalTag, Unit } from '@/shared/types';

import type { ListItemEditableFields, NewListItemContent } from '../domain';

export type ItemUnsubscribe = () => void;

export interface ItemRepositoryObserver<T> {
  readonly next: (value: T) => void;
  readonly error: (error: unknown) => void;
}

export interface ListItemsSnapshot {
  readonly items: readonly ListItem[];
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface WatchListItemsInput {
  readonly listId: string;
  /** The open-list screen requests deleted documents for inline restore/undo. */
  readonly includeDeleted: boolean;
}

export interface CreateListItemCommand {
  readonly actorUid: string;
  readonly listId: string;
  readonly content: NewListItemContent;
}

export interface UpdateListItemCommand {
  readonly actorUid: string;
  readonly listId: string;
  readonly itemId: string;
  /** Name visible before this mutation, retained in the append-only activity snapshot. */
  readonly itemNameSnapshot: string;
  /** Last visible contribution used to apply conflict-safe aggregate deltas offline. */
  readonly previousSummary: ListItemSummarySnapshot;
  readonly changes: ListItemEditableFields;
}

export interface SetListItemCompletionCommand {
  readonly actorUid: string;
  readonly listId: string;
  readonly itemId: string;
  readonly itemNameSnapshot: string;
  readonly previousSummary: ListItemSummarySnapshot;
  readonly completed: boolean;
}

export interface ListItemMutationCommand {
  readonly actorUid: string;
  readonly listId: string;
  readonly itemId: string;
  readonly itemNameSnapshot: string;
  readonly previousSummary: ListItemSummarySnapshot;
}

export interface ListItemSummarySnapshot {
  readonly completed: boolean;
  readonly deleted: boolean;
  readonly estimatedTotalCents: number;
  readonly paidTotalCents: number;
}

export interface ReorderItemPosition {
  readonly itemId: string;
  readonly sortOrder: number;
}

export interface ReorderListItemsCommand {
  readonly actorUid: string;
  readonly listId: string;
  readonly positions: readonly ReorderItemPosition[];
}

/**
 * Persistence port for independent `lists/{listId}/items/{itemId}` documents.
 * Implementations own server timestamps and must write `updatedBy/updatedAt`.
 * Completion writes must atomically keep `completed`, `completedAt` and
 * `completedBy` aligned; reorder operations must be idempotent.
 */
export interface ListItemRepository {
  watchItems(
    input: WatchListItemsInput,
    observer: ItemRepositoryObserver<ListItemsSnapshot>,
  ): ItemUnsubscribe;
  createItem(command: CreateListItemCommand): Promise<ListItem>;
  updateItem(command: UpdateListItemCommand): Promise<void>;
  setCompletion(command: SetListItemCompletionCommand): Promise<void>;
  softDeleteItem(command: ListItemMutationCommand): Promise<void>;
  restoreItem(command: ListItemMutationCommand): Promise<void>;
  purgeItem(command: ListItemMutationCommand): Promise<void>;
  reorderItems(command: ReorderListItemsCommand): Promise<void>;
}

export interface CreatePersonalUnitCommand {
  readonly actorUid: string;
  readonly name: string;
  readonly abbreviation: string;
}

export interface CreatePersonalTagCommand {
  readonly actorUid: string;
  readonly name: string;
}

export interface UpdatePersonalUnitCommand extends CreatePersonalUnitCommand {
  readonly unitId: string;
}

export interface PersonalUnitMutationCommand {
  readonly actorUid: string;
  readonly unitId: string;
}

export interface SetPersonalUnitArchivedCommand extends PersonalUnitMutationCommand {
  readonly archived: boolean;
}

export interface UpdatePersonalTagCommand extends CreatePersonalTagCommand {
  readonly tagId: string;
}

export interface PersonalTagMutationCommand {
  readonly actorUid: string;
  readonly tagId: string;
}

export interface SetPersonalTagArchivedCommand extends PersonalTagMutationCommand {
  readonly archived: boolean;
}

export interface CreatePersonalItemCategoryCommand {
  readonly actorUid: string;
  readonly name: string;
}

export interface UpdatePersonalItemCategoryCommand extends CreatePersonalItemCategoryCommand {
  readonly categoryId: string;
  readonly archived?: boolean;
  readonly sortOrder?: number;
}

export interface ReorderPersonalItemCategoriesCommand {
  readonly actorUid: string;
  readonly orderedCategoryIds: readonly string[];
}

export interface RemovePersonalItemCategoryCommand {
  readonly actorUid: string;
  readonly categoryId: string;
  /** `null` deliberately leaves current consumers without a category. */
  readonly replacementCategoryId: string | null;
}

export type ItemCategoryMigrationPhase = 'personal_catalog' | 'items' | 'category';

export interface ItemCategoryMigrationProgress {
  readonly phase: ItemCategoryMigrationPhase;
  readonly migratedReferences: number;
  readonly completed: boolean;
}

/** Writes user-private reference data used by the item editor. */
export interface ItemReferenceRepository {
  createItemCategory(command: CreatePersonalItemCategoryCommand): Promise<Category>;
  updateItemCategory(command: UpdatePersonalItemCategoryCommand): Promise<void>;
  reorderItemCategories(command: ReorderPersonalItemCategoriesCommand): Promise<void>;
  /**
   * Migrates personal-catalog references and every still-accessible list-item
   * snapshot before tombstoning the category. Price history is immutable.
   */
  removeItemCategory(
    command: RemovePersonalItemCategoryCommand,
    onProgress?: (progress: ItemCategoryMigrationProgress) => void,
  ): Promise<void>;
  createUnit(command: CreatePersonalUnitCommand): Promise<Unit>;
  updateUnit(command: UpdatePersonalUnitCommand): Promise<void>;
  setUnitArchived(command: SetPersonalUnitArchivedCommand): Promise<void>;
  softDeleteUnit(command: PersonalUnitMutationCommand): Promise<void>;
  restoreUnit(command: PersonalUnitMutationCommand): Promise<void>;
  createTag(command: CreatePersonalTagCommand): Promise<PersonalTag>;
  updateTag(command: UpdatePersonalTagCommand): Promise<void>;
  setTagArchived(command: SetPersonalTagArchivedCommand): Promise<void>;
  softDeleteTag(command: PersonalTagMutationCommand): Promise<void>;
  restoreTag(command: PersonalTagMutationCommand): Promise<void>;
}
