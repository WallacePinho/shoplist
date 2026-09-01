import {
  collection,
  collectionGroup,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Firestore,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';

import type {
  CreatePersonalItemCategoryCommand,
  CreatePersonalTagCommand,
  CreatePersonalUnitCommand,
  ItemCategoryMigrationProgress,
  ItemReferenceRepository,
  PersonalTagMutationCommand,
  PersonalUnitMutationCommand,
  RemovePersonalItemCategoryCommand,
  ReorderPersonalItemCategoriesCommand,
  SetPersonalTagArchivedCommand,
  SetPersonalUnitArchivedCommand,
  UpdatePersonalItemCategoryCommand,
  UpdatePersonalTagCommand,
  UpdatePersonalUnitCommand,
} from '@/features/items/application';
import type { Category, PersonalTag, Unit } from '@/shared/types';
import { normalizeSearchText } from '@/shared/utils';
import { categoryInputSchema, personalTagInputSchema, unitInputSchema } from '@/shared/validation';
import { entityIdSchema } from '@/shared/validation/primitives';

import {
  catalogItemConverter,
  listItemConverter,
  listMemberConverter,
  personalCategoryConverter,
  personalCategoryDocumentSchema,
  personalTagDocumentSchema,
  personalUnitDocumentSchema,
  type PersistedListMember,
  type PersistedListItem,
  type PersistedPersonalCategory,
  type PersistedPersonalTag,
  type PersistedPersonalUnit,
} from '../converters';
import { FirestoreItemAuthorizationError } from './firestoreItemRepository';
import { firestorePaths } from './paths';

const CATEGORY_WRITE_PAGE_SIZE = 100;
const MAX_ATOMIC_CATEGORY_REORDER = 450;

function listIdFromMembership(snapshot: QueryDocumentSnapshot<PersistedListMember>): string {
  const listId = snapshot.ref.parent.parent?.id;
  if (listId === undefined) throw new Error('Membership sem lista pai.');
  return entityIdSchema.parse(listId);
}

/** Writes user-private categories, units and tags consumed by the item editor. */
export class FirestoreItemReferenceRepository implements ItemReferenceRepository {
  constructor(
    private readonly firestore: Firestore,
    private readonly authenticatedUid: string,
  ) {
    entityIdSchema.parse(authenticatedUid);
  }

  async createItemCategory(command: CreatePersonalItemCategoryCommand): Promise<Category> {
    this.assertActor(command.actorUid);
    const values = categoryInputSchema.parse({ kind: 'item', name: command.name });
    const existing = await getDocs(
      query(
        collection(this.firestore, firestorePaths.categories(command.actorUid)).withConverter(
          personalCategoryConverter,
        ),
        where('kind', '==', 'item'),
      ),
    );
    const sortOrder =
      existing.docs.reduce((maximum, entry) => Math.max(maximum, entry.data().sortOrder ?? 0), 0) +
      1;
    const reference = doc(collection(this.firestore, firestorePaths.categories(command.actorUid)));
    const timestamp = Timestamp.now();
    const category = personalCategoryDocumentSchema.parse({
      id: reference.id,
      ownerUid: command.actorUid,
      source: 'personal',
      kind: 'item',
      name: values.name,
      normalizedName: normalizeSearchText(values.name),
      sortOrder,
      archived: false,
      deletedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    await this.createReferenceDocument(reference, category);
    return category;
  }

  async updateItemCategory(command: UpdatePersonalItemCategoryCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const values = categoryInputSchema.parse({
      kind: 'item',
      name: command.name,
      sortOrder: command.sortOrder,
    });
    const reference = this.categoryReference(command.actorUid, command.categoryId);
    const currentSnapshot = await getDoc(reference);
    if (!currentSnapshot.exists()) throw new Error('A categoria de item não foi encontrada.');
    const current = currentSnapshot.data();
    this.assertItemCategory(current, command.actorUid);

    const fields: DocumentData = {
      name: values.name,
      normalizedName: normalizeSearchText(values.name),
    };
    if (command.archived !== undefined) fields.archived = command.archived;
    if (values.sortOrder !== undefined) fields.sortOrder = values.sortOrder;
    await this.updateReference(reference, fields);

    if (current.name !== values.name) {
      await this.rewriteAccessibleListItemCategories(
        command.actorUid,
        current.id,
        { id: current.id, name: values.name },
        0,
      );
    }
  }

  async reorderItemCategories(command: ReorderPersonalItemCategoriesCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const categoryIds = [
      ...new Set(command.orderedCategoryIds.map((id) => entityIdSchema.parse(id))),
    ];
    if (categoryIds.length !== command.orderedCategoryIds.length) {
      throw new Error('A ordem contém categorias repetidas.');
    }
    if (categoryIds.length > MAX_ATOMIC_CATEGORY_REORDER) {
      throw new Error('Há categorias demais para uma reordenação atômica.');
    }

    const existing = await getDocs(
      query(
        collection(this.firestore, firestorePaths.categories(command.actorUid)).withConverter(
          personalCategoryConverter,
        ),
        where('kind', '==', 'item'),
      ),
    );
    const existingIds = new Set(
      existing.docs
        .filter((entry) => entry.data().deletedAt == null)
        .map((entry) => entry.data().id),
    );
    if (categoryIds.some((id) => !existingIds.has(id))) {
      throw new Error('A ordem contém uma categoria de item inexistente.');
    }

    const batch = writeBatch(this.firestore);
    categoryIds.forEach((categoryId, index) => {
      batch.update(this.rawCategoryReference(command.actorUid, categoryId), {
        sortOrder: (index + 1) * 1_024,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }

  async removeItemCategory(
    command: RemovePersonalItemCategoryCommand,
    onProgress?: (progress: ItemCategoryMigrationProgress) => void,
  ): Promise<void> {
    this.assertActor(command.actorUid);
    const sourceReference = this.categoryReference(command.actorUid, command.categoryId);
    const sourceSnapshot = await getDocFromServer(sourceReference);
    if (!sourceSnapshot.exists()) throw new Error('A categoria que seria removida não existe.');
    const source = sourceSnapshot.data();
    this.assertItemCategory(source, command.actorUid);
    if (source.deletedAt != null) {
      onProgress?.({ phase: 'category', migratedReferences: 0, completed: true });
      return;
    }

    const replacement = await this.resolveReplacementCategory(
      command.actorUid,
      source,
      command.replacementCategoryId,
    );

    if (!source.archived) {
      await this.updateReference(sourceReference, { archived: true });
    }

    let migratedReferences = await this.rewritePersonalCatalogCategories(
      command.actorUid,
      source.id,
      replacement,
      0,
      onProgress,
    );
    migratedReferences += await this.rewriteAccessibleListItemCategories(
      command.actorUid,
      source.id,
      replacement,
      migratedReferences,
      onProgress,
    );

    await this.updateReference(sourceReference, {
      archived: true,
      deletedAt: serverTimestamp(),
    });
    onProgress?.({ phase: 'category', migratedReferences, completed: true });
  }

  async createUnit(command: CreatePersonalUnitCommand): Promise<Unit> {
    this.assertActor(command.actorUid);
    const values = unitInputSchema.parse(command);
    const reference = doc(collection(this.firestore, firestorePaths.units(command.actorUid)));
    const timestamp = Timestamp.now();
    const unit = personalUnitDocumentSchema.parse({
      id: reference.id,
      ownerUid: command.actorUid,
      name: values.name,
      normalizedName: normalizeSearchText(values.name),
      abbreviation: values.abbreviation,
      isCustom: true,
      archived: false,
      deletedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    await this.createReferenceDocument(reference, unit);
    return unit;
  }

  async updateUnit(command: UpdatePersonalUnitCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const values = unitInputSchema.parse(command);
    await this.updateReference(this.unitReference(command.actorUid, command.unitId), {
      name: values.name,
      normalizedName: normalizeSearchText(values.name),
      abbreviation: values.abbreviation,
    });
  }

  async setUnitArchived(command: SetPersonalUnitArchivedCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.updateReference(this.unitReference(command.actorUid, command.unitId), {
      archived: command.archived,
    });
  }

  async softDeleteUnit(command: PersonalUnitMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.updateReference(this.unitReference(command.actorUid, command.unitId), {
      deletedAt: serverTimestamp(),
    });
  }

  async restoreUnit(command: PersonalUnitMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.updateReference(this.unitReference(command.actorUid, command.unitId), {
      deletedAt: null,
    });
  }

  async createTag(command: CreatePersonalTagCommand): Promise<PersonalTag> {
    this.assertActor(command.actorUid);
    const values = personalTagInputSchema.parse(command);
    const reference = doc(collection(this.firestore, firestorePaths.tags(command.actorUid)));
    const timestamp = Timestamp.now();
    const tag = personalTagDocumentSchema.parse({
      id: reference.id,
      ownerUid: command.actorUid,
      name: values.name,
      normalizedName: normalizeSearchText(values.name),
      archived: false,
      deletedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    await this.createReferenceDocument(reference, tag);
    return tag;
  }

  async updateTag(command: UpdatePersonalTagCommand): Promise<void> {
    this.assertActor(command.actorUid);
    const values = personalTagInputSchema.parse(command);
    await this.updateReference(this.tagReference(command.actorUid, command.tagId), {
      name: values.name,
      normalizedName: normalizeSearchText(values.name),
    });
  }

  async setTagArchived(command: SetPersonalTagArchivedCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.updateReference(this.tagReference(command.actorUid, command.tagId), {
      archived: command.archived,
    });
  }

  async softDeleteTag(command: PersonalTagMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.updateReference(this.tagReference(command.actorUid, command.tagId), {
      deletedAt: serverTimestamp(),
    });
  }

  async restoreTag(command: PersonalTagMutationCommand): Promise<void> {
    this.assertActor(command.actorUid);
    await this.updateReference(this.tagReference(command.actorUid, command.tagId), {
      deletedAt: null,
    });
  }

  private assertActor(actorUid: string): void {
    if (entityIdSchema.parse(actorUid) !== this.authenticatedUid) {
      throw new FirestoreItemAuthorizationError();
    }
  }

  private unitReference(actorUid: string, unitId: string) {
    return doc(this.firestore, firestorePaths.units(actorUid), entityIdSchema.parse(unitId));
  }

  private rawCategoryReference(actorUid: string, categoryId: string) {
    return doc(
      this.firestore,
      firestorePaths.categories(entityIdSchema.parse(actorUid)),
      entityIdSchema.parse(categoryId),
    );
  }

  private categoryReference(actorUid: string, categoryId: string) {
    return this.rawCategoryReference(actorUid, categoryId).withConverter(personalCategoryConverter);
  }

  private tagReference(actorUid: string, tagId: string) {
    return doc(this.firestore, firestorePaths.tags(actorUid), entityIdSchema.parse(tagId));
  }

  private async createReferenceDocument(
    reference: ReturnType<typeof doc>,
    value: PersistedPersonalCategory | PersistedPersonalUnit | PersistedPersonalTag,
  ): Promise<void> {
    const { id: _documentId, createdAt: _createdAt, updatedAt: _updatedAt, ...document } = value;
    void _documentId;
    void _createdAt;
    void _updatedAt;
    await writeBatch(this.firestore)
      .set(reference, {
        ...document,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      .commit();
  }

  private async updateReference(
    reference: ReturnType<typeof doc>,
    fields: DocumentData,
  ): Promise<void> {
    await updateDoc(reference, { ...fields, updatedAt: serverTimestamp() });
  }

  private assertItemCategory(category: Category, actorUid: string): void {
    if (
      category.kind !== 'item' ||
      category.source !== 'personal' ||
      category.ownerUid !== actorUid
    ) {
      throw new FirestoreItemAuthorizationError();
    }
  }

  private async resolveReplacementCategory(
    actorUid: string,
    source: Category,
    replacementCategoryId: string | null,
  ): Promise<Category | null> {
    if (replacementCategoryId === null) return null;
    const replacementId = entityIdSchema.parse(replacementCategoryId);
    if (replacementId === source.id) {
      throw new Error('A categoria de destino deve ser diferente da categoria removida.');
    }
    const snapshot = await getDocFromServer(this.categoryReference(actorUid, replacementId));
    if (!snapshot.exists()) throw new Error('A categoria de destino não foi encontrada.');
    const replacement = snapshot.data();
    this.assertItemCategory(replacement, actorUid);
    if (replacement.archived || replacement.deletedAt != null) {
      throw new Error('Escolha uma categoria pessoal ativa como destino.');
    }
    return replacement;
  }

  private async rewritePersonalCatalogCategories(
    actorUid: string,
    sourceCategoryId: string,
    replacement: Pick<Category, 'id' | 'name'> | null,
    migratedBefore: number,
    onProgress?: (progress: ItemCategoryMigrationProgress) => void,
  ): Promise<number> {
    let migrated = 0;
    while (true) {
      const page = await getDocsFromServer(
        query(
          collection(this.firestore, firestorePaths.personalCatalog(actorUid)).withConverter(
            catalogItemConverter,
          ),
          where('categoryId', '==', sourceCategoryId),
          limit(CATEGORY_WRITE_PAGE_SIZE),
        ),
      );
      if (page.empty) return migrated;
      const batch = writeBatch(this.firestore);
      for (const entry of page.docs) {
        batch.update(entry.ref, {
          categoryId: replacement?.id ?? null,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      migrated += page.size;
      onProgress?.({
        phase: 'personal_catalog',
        migratedReferences: migratedBefore + migrated,
        completed: false,
      });
    }
  }

  private async rewriteAccessibleListItemCategories(
    actorUid: string,
    sourceCategoryId: string,
    replacement: Pick<Category, 'id' | 'name'> | null,
    migratedBefore: number,
    onProgress?: (progress: ItemCategoryMigrationProgress) => void,
  ): Promise<number> {
    let migrated = 0;
    let cursor: QueryDocumentSnapshot<PersistedListMember> | null = null;
    while (true) {
      const constraints: QueryConstraint[] = [
        where('uid', '==', actorUid),
        orderBy('joinedAt', 'desc'),
        limit(CATEGORY_WRITE_PAGE_SIZE),
      ];
      if (cursor !== null) constraints.push(startAfter(cursor));
      const memberships = await getDocsFromServer(
        query(
          collectionGroup(this.firestore, 'members').withConverter(listMemberConverter),
          ...constraints,
        ),
      );
      if (memberships.empty) return migrated;

      for (const membership of memberships.docs) {
        if (membership.data().role === 'viewer') continue;
        const listId = listIdFromMembership(membership);
        let itemCursor: QueryDocumentSnapshot<PersistedListItem> | null = null;
        while (true) {
          const itemConstraints: QueryConstraint[] = [
            where('categoryId', '==', sourceCategoryId),
            orderBy(documentId()),
            limit(CATEGORY_WRITE_PAGE_SIZE),
          ];
          if (itemCursor !== null) itemConstraints.push(startAfter(itemCursor));
          const page = await getDocsFromServer(
            query(
              collection(this.firestore, firestorePaths.listItems(listId)).withConverter(
                listItemConverter,
              ),
              ...itemConstraints,
            ),
          );
          if (page.empty) break;
          const batch = writeBatch(this.firestore);
          for (const entry of page.docs) {
            batch.update(entry.ref, {
              categoryId: replacement?.id ?? null,
              categoryNameSnapshot: replacement?.name ?? null,
              updatedBy: actorUid,
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
          migrated += page.size;
          onProgress?.({
            phase: 'items',
            migratedReferences: migratedBefore + migrated,
            completed: false,
          });
          itemCursor = page.docs.at(-1) ?? null;
          if (page.size < CATEGORY_WRITE_PAGE_SIZE) break;
        }
      }

      cursor = memberships.docs.at(-1) ?? null;
      if (memberships.size < CATEGORY_WRITE_PAGE_SIZE) return migrated;
    }
  }
}
