import type { CatalogItem, Category, UnitReference } from '@/shared/types';

import type { CatalogUsageSignal, PersonalCatalogReferenceData } from '../domain';

export type CatalogUnsubscribe = () => void;

export interface CatalogRepositoryObserver<T> {
  readonly next: (value: T) => void;
  readonly error: (error: unknown) => void;
}

export interface CatalogSnapshotMetadata {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface GlobalCatalogCollectionSnapshot extends CatalogSnapshotMetadata {
  readonly data: readonly CatalogItem[];
}

export interface GlobalCatalogReader {
  getItem(itemId: string): Promise<CatalogItem | null>;
  listItems(options?: { readonly limit?: number }): Promise<readonly CatalogItem[]>;
  searchItems(term: string, options?: { readonly limit?: number }): Promise<readonly CatalogItem[]>;
  subscribeToSearch(
    term: string,
    observer: CatalogRepositoryObserver<GlobalCatalogCollectionSnapshot>,
    options?: { readonly limit?: number },
  ): CatalogUnsubscribe;
  listCategories(kind?: Category['kind']): Promise<readonly Category[]>;
}

export interface PersonalCatalogItemsSnapshot extends CatalogSnapshotMetadata {
  readonly items: readonly CatalogItem[];
  readonly hasMore: boolean;
}

export interface CatalogReferenceDataSnapshot extends CatalogSnapshotMetadata {
  readonly data: PersonalCatalogReferenceData;
}

export interface CatalogUsageSnapshot extends CatalogSnapshotMetadata {
  readonly signals: readonly CatalogUsageSignal[];
}

export interface WatchPersonalCatalogInput {
  readonly actorUid: string;
  readonly searchTerm: string;
  readonly archived: boolean;
  readonly pageSize: number;
}

export interface WatchDeletedPersonalCatalogInput {
  readonly actorUid: string;
  readonly pageSize: number;
}

export interface CatalogItemContent {
  readonly name: string;
  readonly normalizedName: string;
  readonly categoryId: string | null;
  readonly defaultUnit: UnitReference | null;
  readonly tags: readonly string[];
  readonly basedOnGlobalItemId: string | null;
  readonly aliases: readonly string[];
  readonly searchTokens: readonly string[];
  readonly searchPrefixes: readonly string[];
}

export interface CreatePersonalCatalogItemCommand extends CatalogItemContent {
  readonly actorUid: string;
  readonly favorite: boolean;
}

export interface UpdatePersonalCatalogItemCommand extends CatalogItemContent {
  readonly actorUid: string;
  readonly itemId: string;
  readonly favorite: boolean;
}

export interface PersonalCatalogItemMutationCommand {
  readonly actorUid: string;
  readonly itemId: string;
}

export interface SetPersonalCatalogFavoriteCommand extends PersonalCatalogItemMutationCommand {
  readonly favorite: boolean;
}

export interface SetPersonalCatalogArchivedCommand extends PersonalCatalogItemMutationCommand {
  readonly archived: boolean;
}

/**
 * User-owned persistence port. Its Firestore implementation lives outside the
 * feature so UI and business rules never know collection paths or serializers.
 */
export interface PersonalCatalogRepository {
  watchItems(
    input: WatchPersonalCatalogInput,
    observer: CatalogRepositoryObserver<PersonalCatalogItemsSnapshot>,
  ): CatalogUnsubscribe;
  watchDeletedItems(
    input: WatchDeletedPersonalCatalogInput,
    observer: CatalogRepositoryObserver<PersonalCatalogItemsSnapshot>,
  ): CatalogUnsubscribe;
  watchReferenceData(
    actorUid: string,
    observer: CatalogRepositoryObserver<CatalogReferenceDataSnapshot>,
  ): CatalogUnsubscribe;
  getItem(actorUid: string, itemId: string): Promise<CatalogItem | null>;
  findByGlobalItemId(actorUid: string, globalItemId: string): Promise<CatalogItem | null>;
  createItem(command: CreatePersonalCatalogItemCommand): Promise<CatalogItem>;
  updateItem(command: UpdatePersonalCatalogItemCommand): Promise<void>;
  setFavorite(command: SetPersonalCatalogFavoriteCommand): Promise<void>;
  setArchived(command: SetPersonalCatalogArchivedCommand): Promise<void>;
  softDeleteItem(command: PersonalCatalogItemMutationCommand): Promise<void>;
  restoreDeletedItem(command: PersonalCatalogItemMutationCommand): Promise<void>;
  purgeItem(command: PersonalCatalogItemMutationCommand): Promise<void>;
}

/** Usage is derived from list and purchase snapshots, not stored on catalog items. */
export interface CatalogUsageRepository {
  watchUsage(
    actorUid: string,
    observer: CatalogRepositoryObserver<CatalogUsageSnapshot>,
  ): CatalogUnsubscribe;
}
