import type { AppList, Category, ListMember, ListStatus, ListTemplate } from '@/shared/types';
import type { CreateListInput, UpdateListInput } from '@/shared/validation';

import type { DuplicateListItemSource, ListSummary } from '../domain';

export type Unsubscribe = () => void;

export interface RepositoryObserver<T> {
  readonly next: (value: T) => void;
  readonly error: (error: unknown) => void;
}

export interface ListCollectionSnapshot {
  readonly lists: readonly ListSummary[];
  /** True when another page can be requested by increasing `pageSize`. */
  readonly hasMore: boolean;
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface ListCategoriesSnapshot {
  readonly categories: readonly Category[];
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface WatchAccessibleListsInput {
  readonly actorUid: string;
  readonly pageSize: number;
}

export interface CreateListCommand extends CreateListInput {
  readonly actorUid: string;
}

export interface CreateListFromTemplateCommand extends CreateListCommand {
  readonly templateId: string;
}

export interface UpdateListCommand {
  readonly listId: string;
  readonly actorUid: string;
  readonly changes: UpdateListInput;
}

export interface ChangeListStatusCommand {
  readonly listId: string;
  readonly actorUid: string;
  readonly status: ListStatus;
}

export interface ListMutationCommand {
  readonly listId: string;
  readonly actorUid: string;
}

export interface CreateListCategoryCommand {
  readonly actorUid: string;
  readonly name: string;
}

export interface UpdateListCategoryCommand extends CreateListCategoryCommand {
  readonly categoryId: string;
  readonly archived?: boolean;
  readonly sortOrder?: number;
}

export interface ReorderListCategoriesCommand {
  readonly actorUid: string;
  readonly orderedCategoryIds: readonly string[];
}

export interface RemovePersonalCategoryCommand {
  readonly actorUid: string;
  readonly categoryId: string;
  /** `null` deliberately removes the category reference without deleting its consumers. */
  readonly replacementCategoryId: string | null;
}

export type CategoryReferenceMigrationPhase = 'personal_catalog' | 'lists' | 'items' | 'category';

export interface CategoryReferenceMigrationProgress {
  readonly phase: CategoryReferenceMigrationPhase;
  readonly migratedReferences: number;
  readonly completed: boolean;
}

export interface DuplicationSource {
  readonly list: ListSummary;
  readonly items: readonly DuplicateListItemSource[];
  readonly members: readonly ListMember[];
}

export interface DuplicateListCommand {
  readonly actorUid: string;
  /** Stable across retries of the same submit; also becomes the target list ID. */
  readonly operationId: string;
  readonly sourceListId: string;
  readonly newName: string;
  readonly selectedItemIds: readonly string[];
  /** False unless the user opted in explicitly. */
  readonly copyMembers: boolean;
}

export type PurgePhase =
  | 'items'
  | 'members'
  | 'purchase_session_records'
  | 'purchase_sessions'
  | 'price_records'
  | 'activity'
  | 'invitations'
  | 'list';

export interface PurgeProgress {
  readonly phase: PurgePhase;
  readonly deletedDocuments: number;
  readonly completed: boolean;
}

/**
 * Persistence port for the list aggregate. Implementations must re-check owner
 * authorization and use transactional/batched writes for coordinated changes.
 */
export interface ListRepository {
  watchAccessibleLists(
    input: WatchAccessibleListsInput,
    observer: RepositoryObserver<ListCollectionSnapshot>,
  ): Unsubscribe;
  watchList(listId: string, observer: RepositoryObserver<ListSummary | null>): Unsubscribe;
  watchTrash(actorUid: string, observer: RepositoryObserver<ListCollectionSnapshot>): Unsubscribe;
  watchListCategories(
    actorUid: string,
    observer: RepositoryObserver<ListCategoriesSnapshot>,
  ): Unsubscribe;

  createList(command: CreateListCommand): Promise<AppList>;
  listTemplates(actorUid: string): Promise<readonly ListTemplate[]>;
  createListFromTemplate(command: CreateListFromTemplateCommand): Promise<AppList>;
  updateList(command: UpdateListCommand): Promise<void>;
  changeListStatus(command: ChangeListStatusCommand): Promise<void>;
  softDeleteList(command: ListMutationCommand): Promise<void>;
  /**
   * Account-removal preparation that atomically cancels an active purchase
   * session, clears its pointer and tombstones the owned list.
   */
  prepareOwnedListForPurge(command: ListMutationCommand): Promise<void>;
  restoreList(command: ListMutationCommand): Promise<void>;
  purgeList(
    command: ListMutationCommand,
    onProgress?: (progress: PurgeProgress) => void,
  ): Promise<void>;

  createListCategory(command: CreateListCategoryCommand): Promise<Category>;
  updateListCategory(command: UpdateListCategoryCommand): Promise<void>;
  reorderListCategories(command: ReorderListCategoriesCommand): Promise<void>;
  /**
   * Migrates every reachable reference page before tombstoning the personal
   * category. Consumers are updated in place and are never deleted.
   */
  removePersonalCategory(
    command: RemovePersonalCategoryCommand,
    onProgress?: (progress: CategoryReferenceMigrationProgress) => void,
  ): Promise<void>;

  loadDuplicationSource(listId: string, actorUid: string): Promise<DuplicationSource>;
  /**
   * Re-reads the source and applies the pure duplication transformations. The
   * new list is active and owned by `actorUid`; member copying is opt-in.
   */
  duplicateList(command: DuplicateListCommand): Promise<AppList>;
}
