import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type DocumentData,
  type Firestore,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';

import type {
  CatalogItemContent,
  CatalogReferenceDataSnapshot,
  CreatePersonalCatalogItemCommand,
  PersonalCatalogItemMutationCommand,
  PersonalCatalogItemsSnapshot,
  PersonalCatalogRepository,
  SetPersonalCatalogArchivedCommand,
  SetPersonalCatalogFavoriteCommand,
  UpdatePersonalCatalogItemCommand,
  WatchDeletedPersonalCatalogInput,
  WatchPersonalCatalogInput,
} from '@/features/catalog/application';
import type { CatalogRepositoryObserver } from '@/features/catalog/application';
import type { CatalogItem, Category, PersonalTag, Unit } from '@/shared/types';
import { buildSearchIndex, tokenizeSearchText } from '@/shared/utils';
import { catalogItemInputSchema } from '@/shared/validation';
import { entityIdSchema } from '@/shared/validation/primitives';

import {
  personalCatalogItemConverter,
  personalCategoryConverter,
  personalTagConverter,
  personalUnitConverter,
  type PersistedPersonalCatalogItem,
} from '../converters';
import { firestorePaths } from './paths';

const DEFAULT_PAGE_SIZE = 30;
const MAX_PAGE_SIZE = 200;
const FIND_BY_GLOBAL_LIMIT = 10;

export class FirestorePersonalCatalogAuthorizationError extends Error {
  readonly code = 'permission-denied';

  constructor() {
    super('Você não tem permissão para acessar este catálogo pessoal.');
    this.name = 'FirestorePersonalCatalogAuthorizationError';
  }
}

export class FirestorePersonalCatalogNotFoundError extends Error {
  readonly code = 'not-found';

  constructor() {
    super('O item pessoal não foi encontrado.');
    this.name = 'FirestorePersonalCatalogNotFoundError';
  }
}

export class FirestorePersonalCatalogConsistencyError extends Error {
  readonly code = 'failed-precondition';

  constructor(message: string) {
    super(message);
    this.name = 'FirestorePersonalCatalogConsistencyError';
  }
}

interface ReferenceState<T> {
  readonly data: readonly T[];
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

function validatePageSize(value: number | undefined): number {
  const pageSize = value ?? DEFAULT_PAGE_SIZE;
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    throw new RangeError(`O tamanho da página deve estar entre 1 e ${MAX_PAGE_SIZE}.`);
  }
  return pageSize;
}

function catalogContentDocumentData(content: CatalogItemContent, favorite: boolean): DocumentData {
  const values = catalogItemInputSchema.parse({
    name: content.name,
    categoryId: content.categoryId,
    defaultUnit: content.defaultUnit,
    tags: [...content.tags],
    basedOnGlobalItemId: content.basedOnGlobalItemId,
    aliases: [...content.aliases],
    favorite,
  });
  const aliases = values.aliases ?? [];
  const tags = values.tags ?? [];
  const searchIndex = buildSearchIndex(values.name, [...aliases, ...tags]);

  return {
    name: values.name,
    normalizedName: searchIndex.normalizedText,
    categoryId: values.categoryId ?? null,
    defaultUnit:
      values.defaultUnit == null
        ? null
        : {
            id: values.defaultUnit.id ?? null,
            name: values.defaultUnit.name,
            abbreviation: values.defaultUnit.abbreviation,
          },
    tags,
    basedOnGlobalItemId: values.basedOnGlobalItemId ?? null,
    aliases,
    searchTokens: searchIndex.tokens.slice(0, 80),
    searchPrefixes: searchIndex.prefixes.slice(0, 120),
    favorite,
  };
}

function sortReferenceData<T extends { normalizedName: string; sortOrder?: number }>(
  values: readonly T[],
): readonly T[] {
  return [...values].sort(
    (left, right) =>
      (left.sortOrder ?? Number.MAX_SAFE_INTEGER) - (right.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
      left.normalizedName.localeCompare(right.normalizedName, 'pt-BR'),
  );
}

export class FirestorePersonalCatalogRepository implements PersonalCatalogRepository {
  constructor(
    private readonly firestore: Firestore,
    private readonly authenticatedUid: string,
  ) {
    entityIdSchema.parse(authenticatedUid);
  }

  watchItems(
    input: WatchPersonalCatalogInput,
    observer: CatalogRepositoryObserver<PersonalCatalogItemsSnapshot>,
  ): Unsubscribe {
    this.assertActor(input.actorUid);
    const pageSize = validatePageSize(input.pageSize);
    const sourceQuery = this.itemsQuery(input, pageSize + 1);
    return onSnapshot(
      sourceQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        observer.next({
          items: snapshot.docs.slice(0, pageSize).map((entry) => entry.data()),
          hasMore: pageSize < MAX_PAGE_SIZE && snapshot.docs.length > pageSize,
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        });
      },
      (error) => observer.error(error),
    );
  }

  watchDeletedItems(
    input: WatchDeletedPersonalCatalogInput,
    observer: CatalogRepositoryObserver<PersonalCatalogItemsSnapshot>,
  ): Unsubscribe {
    this.assertActor(input.actorUid);
    const pageSize = validatePageSize(input.pageSize);
    const sourceQuery = query(
      collection(this.firestore, firestorePaths.personalCatalog(input.actorUid)).withConverter(
        personalCatalogItemConverter,
      ),
      where('deletedAt', '!=', null),
      orderBy('deletedAt', 'desc'),
      limit(pageSize + 1),
    );
    return onSnapshot(
      sourceQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        observer.next({
          items: snapshot.docs.slice(0, pageSize).map((entry) => entry.data()),
          hasMore: pageSize < MAX_PAGE_SIZE && snapshot.docs.length > pageSize,
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        });
      },
      (error) => observer.error(error),
    );
  }

  watchReferenceData(
    actorUid: string,
    observer: CatalogRepositoryObserver<CatalogReferenceDataSnapshot>,
  ): Unsubscribe {
    this.assertActor(actorUid);
    let categories: ReferenceState<Category> | undefined;
    let units: ReferenceState<Unit> | undefined;
    let tags: ReferenceState<PersonalTag> | undefined;

    const emit = () => {
      if (categories === undefined || units === undefined || tags === undefined) return;
      observer.next({
        data: {
          personalCategories: sortReferenceData(categories.data),
          personalUnits: sortReferenceData(units.data),
          personalTags: sortReferenceData(tags.data),
        },
        fromCache: categories.fromCache || units.fromCache || tags.fromCache,
        hasPendingWrites:
          categories.hasPendingWrites || units.hasPendingWrites || tags.hasPendingWrites,
      });
    };

    const categoryQuery = query(
      collection(this.firestore, firestorePaths.categories(actorUid)).withConverter(
        personalCategoryConverter,
      ),
      where('kind', '==', 'item'),
    );
    const unitQuery = query(
      collection(this.firestore, firestorePaths.units(actorUid)).withConverter(
        personalUnitConverter,
      ),
    );
    const tagQuery = query(
      collection(this.firestore, firestorePaths.tags(actorUid)).withConverter(personalTagConverter),
    );

    const categoryUnsubscribe = onSnapshot(
      categoryQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        categories = {
          data: snapshot.docs.map((entry) => entry.data()),
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        };
        emit();
      },
      (error) => observer.error(error),
    );
    const unitUnsubscribe = onSnapshot(
      unitQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        units = {
          data: snapshot.docs.map((entry) => entry.data()),
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        };
        emit();
      },
      (error) => observer.error(error),
    );
    const tagUnsubscribe = onSnapshot(
      tagQuery,
      { includeMetadataChanges: true },
      (snapshot) => {
        tags = {
          data: snapshot.docs.map((entry) => entry.data()),
          fromCache: snapshot.metadata.fromCache,
          hasPendingWrites: snapshot.metadata.hasPendingWrites,
        };
        emit();
      },
      (error) => observer.error(error),
    );

    return () => {
      categoryUnsubscribe();
      unitUnsubscribe();
      tagUnsubscribe();
    };
  }

  async getItem(actorUid: string, itemId: string): Promise<CatalogItem | null> {
    this.assertActor(actorUid);
    const snapshot = await getDoc(this.itemReference(actorUid, itemId));
    return snapshot.exists() ? snapshot.data() : null;
  }

  async findByGlobalItemId(actorUid: string, globalItemId: string): Promise<CatalogItem | null> {
    this.assertActor(actorUid);
    const parsedGlobalItemId = entityIdSchema.parse(globalItemId);
    const snapshot = await getDocs(
      query(
        collection(this.firestore, firestorePaths.personalCatalog(actorUid)).withConverter(
          personalCatalogItemConverter,
        ),
        where('basedOnGlobalItemId', '==', parsedGlobalItemId),
        limit(FIND_BY_GLOBAL_LIMIT),
      ),
    );
    return (
      snapshot.docs
        .map((entry) => entry.data())
        .sort(
          (left, right) =>
            Number(left.deletedAt != null) - Number(right.deletedAt != null) ||
            (right.updatedAt?.toMillis() ?? -1) - (left.updatedAt?.toMillis() ?? -1),
        )[0] ?? null
    );
  }

  async createItem(command: CreatePersonalCatalogItemCommand): Promise<CatalogItem> {
    this.assertActor(command.actorUid);
    const reference = doc(
      collection(this.firestore, firestorePaths.personalCatalog(command.actorUid)),
    );
    const content = catalogContentDocumentData(command, command.favorite);
    const optimisticTimestamp = Timestamp.now();
    await writeBatch(this.firestore)
      .set(reference, {
        source: 'personal',
        ownerUid: command.actorUid,
        ...content,
        archived: false,
        deletedAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      .commit();

    return {
      id: reference.id,
      source: 'personal',
      ownerUid: command.actorUid,
      name: content.name as string,
      normalizedName: content.normalizedName as string,
      categoryId: content.categoryId as string | null,
      defaultUnit: content.defaultUnit as PersistedPersonalCatalogItem['defaultUnit'],
      tags: content.tags as string[],
      basedOnGlobalItemId: content.basedOnGlobalItemId as string | null,
      aliases: content.aliases as string[],
      searchTokens: content.searchTokens as string[],
      searchPrefixes: content.searchPrefixes as string[],
      favorite: command.favorite,
      archived: false,
      deletedAt: null,
      createdAt: optimisticTimestamp,
      updatedAt: optimisticTimestamp,
    };
  }

  async updateItem(command: UpdatePersonalCatalogItemCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const content = catalogContentDocumentData(command, command.favorite);
    await writeBatch(this.firestore)
      .update(this.rawItemReference(command.actorUid, command.itemId), {
        ...content,
        updatedAt: serverTimestamp(),
      })
      .commit();
  }

  async setFavorite(command: SetPersonalCatalogFavoriteCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.updateFields(command, { favorite: command.favorite });
  }

  async setArchived(command: SetPersonalCatalogArchivedCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.updateFields(command, { archived: command.archived });
  }

  async softDeleteItem(command: PersonalCatalogItemMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.updateFields(command, { deletedAt: serverTimestamp() });
  }

  async restoreDeletedItem(command: PersonalCatalogItemMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.updateFields(command, { deletedAt: null });
  }

  async purgeItem(command: PersonalCatalogItemMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const reference = this.itemReference(command.actorUid, command.itemId);
    await runTransaction(this.firestore, async (transaction) => {
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists()) return;
      if (snapshot.data().deletedAt == null) {
        throw new FirestorePersonalCatalogConsistencyError(
          'O item precisa estar na lixeira antes da exclusão permanente.',
        );
      }
      transaction.delete(reference);
    });
  }

  private assertActor(actorUid: string): void {
    if (entityIdSchema.parse(actorUid) !== this.authenticatedUid) {
      throw new FirestorePersonalCatalogAuthorizationError();
    }
  }

  private itemsQuery(input: WatchPersonalCatalogInput, resultLimit: number) {
    const normalizedTerm = tokenizeSearchText(input.searchTerm)[0] ?? '';
    const constraints: QueryConstraint[] = [
      where('deletedAt', '==', null),
      where('archived', '==', input.archived),
    ];
    if (normalizedTerm.length > 0) {
      constraints.push(where('searchPrefixes', 'array-contains', normalizedTerm.slice(0, 32)));
    }
    constraints.push(orderBy('normalizedName', 'asc'), limit(resultLimit));
    return query(
      collection(this.firestore, firestorePaths.personalCatalog(input.actorUid)).withConverter(
        personalCatalogItemConverter,
      ),
      ...constraints,
    );
  }

  private itemReference(actorUid: string, itemId: string) {
    return doc(
      this.firestore,
      firestorePaths.personalCatalog(actorUid),
      entityIdSchema.parse(itemId),
    ).withConverter(personalCatalogItemConverter);
  }

  private rawItemReference(actorUid: string, itemId: string) {
    return doc(
      this.firestore,
      firestorePaths.personalCatalog(actorUid),
      entityIdSchema.parse(itemId),
    );
  }

  private async updateFields(
    command: PersonalCatalogItemMutationCommand,
    fields: DocumentData,
  ): Promise<void> {
    await writeBatch(this.firestore)
      .update(this.rawItemReference(command.actorUid, command.itemId), {
        ...fields,
        updatedAt: serverTimestamp(),
      })
      .commit();
  }
}
