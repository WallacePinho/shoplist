import { readFileSync } from 'node:fs';

import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, Timestamp, type DocumentData, type Firestore } from 'firebase/firestore';

import type {
  CatalogRepositoryObserver,
  CatalogReferenceDataSnapshot,
  CatalogUsageSnapshot,
  PersonalCatalogItemsSnapshot,
} from '@/features/catalog/application';
import { prepareCatalogItemContent } from '@/features/catalog/application';

import { FirestoreCatalogUsageRepository } from '../repositories/catalogUsageRepository';
import { FirestorePersonalCatalogRepository } from '../repositories/personalCatalogRepository';

const PROJECT_ID = process.env.GCLOUD_PROJECT ?? 'shoplist-local';
const RULES = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');
const FIXED_TIME = Timestamp.fromDate(new Date('2026-08-15T12:00:00.000Z'));

let testEnvironment: RulesTestEnvironment;

function emulatorAddress(): { host: string; port: number } {
  const [host = '127.0.0.1', portText = '8080'] = (
    process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
  ).split(':');
  return { host, port: Number(portText) };
}

function context(uid: string): RulesTestContext {
  return testEnvironment.authenticatedContext(uid, {
    email: `${uid}@example.com`,
    email_verified: true,
  });
}

function firestore(uid: string): Firestore {
  return context(uid).firestore() as unknown as Firestore;
}

function nextSnapshot<T>(
  subscribe: (observer: CatalogRepositoryObserver<T>) => () => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let unsubscribe: () => void = () => undefined;
    unsubscribe = subscribe({
      next: (value) => {
        resolve(value);
        queueMicrotask(unsubscribe);
      },
      error: reject,
    });
  });
}

function listDocument(ownerUid: string, name: string): DocumentData {
  return {
    name,
    normalizedName: name.toLocaleLowerCase('pt-BR'),
    type: 'shopping',
    ownerUid,
    status: 'active',
    sortMode: 'category',
    completedItemsBehavior: 'move_to_bottom',
    activePurchaseSessionId: null,
    deletedAt: null,
    createdBy: ownerUid,
    createdAt: FIXED_TIME,
    updatedBy: ownerUid,
    updatedAt: FIXED_TIME,
  };
}

function listItemDocument(
  listId: string,
  actorUid: string,
  catalogItemId: string,
  name: string,
): DocumentData {
  return {
    listId,
    productKey: `global:${catalogItemId}`,
    catalogSource: 'global',
    catalogItemId,
    name,
    normalizedName: name.toLocaleLowerCase('pt-BR'),
    completed: false,
    completedAt: null,
    completedBy: null,
    deletedAt: null,
    createdBy: actorUid,
    createdAt: FIXED_TIME,
    updatedBy: actorUid,
    updatedAt: FIXED_TIME,
  };
}

beforeAll(async () => {
  const { host, port } = emulatorAddress();
  testEnvironment = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host, port, rules: RULES },
  });
});

beforeEach(async () => {
  await testEnvironment.clearFirestore();
});

afterAll(async () => {
  await testEnvironment.cleanup();
});

describe('Firestore catalog repositories under Security Rules', () => {
  it('persists, searches, updates, archives and purges a personal catalog item', async () => {
    const repository = new FirestorePersonalCatalogRepository(firestore('user-a'), 'user-a');
    const content = prepareCatalogItemContent({
      name: 'Café Pilão 500g',
      categoryId: null,
      defaultUnit: { name: 'pacote', abbreviation: 'pct' },
      aliases: ['café torrado'],
      tags: ['café da manhã'],
      basedOnGlobalItemId: 'global-coffee',
      favorite: true,
    });
    const created = await repository.createItem({ ...content, actorUid: 'user-a' });

    expect(created.source).toBe('personal');
    expect(created.ownerUid).toBe('user-a');
    expect((await repository.getItem('user-a', created.id))?.deletedAt).toBeNull();
    expect((await repository.findByGlobalItemId('user-a', 'global-coffee'))?.id).toBe(created.id);

    const active = await nextSnapshot<PersonalCatalogItemsSnapshot>((observer) =>
      repository.watchItems(
        {
          actorUid: 'user-a',
          searchTerm: 'cafe',
          archived: false,
          pageSize: 20,
        },
        observer,
      ),
    );
    expect(active.items.map((item) => item.id)).toEqual([created.id]);

    const updatedContent = prepareCatalogItemContent(
      {
        name: 'Café Pilão 250g',
        categoryId: null,
        defaultUnit: { name: 'pacote', abbreviation: 'pct' },
        aliases: ['café forte'],
        tags: ['café da manhã'],
        favorite: false,
      },
      'global-coffee',
    );
    await repository.updateItem({
      ...updatedContent,
      actorUid: 'user-a',
      itemId: created.id,
    });
    await repository.setFavorite({ actorUid: 'user-a', itemId: created.id, favorite: true });
    await repository.setArchived({ actorUid: 'user-a', itemId: created.id, archived: true });

    const archived = await nextSnapshot<PersonalCatalogItemsSnapshot>((observer) =>
      repository.watchItems(
        {
          actorUid: 'user-a',
          searchTerm: 'cafe',
          archived: true,
          pageSize: 20,
        },
        observer,
      ),
    );
    expect(archived.items[0]).toEqual(
      expect.objectContaining({ name: 'Café Pilão 250g', favorite: true, archived: true }),
    );

    await repository.softDeleteItem({ actorUid: 'user-a', itemId: created.id });
    expect((await repository.getItem('user-a', created.id))?.deletedAt).not.toBeNull();
    const deleted = await nextSnapshot<PersonalCatalogItemsSnapshot>((observer) =>
      repository.watchDeletedItems({ actorUid: 'user-a', pageSize: 20 }, observer),
    );
    expect(deleted.items).toEqual([
      expect.objectContaining({ id: created.id, name: 'Café Pilão 250g' }),
    ]);
    await repository.restoreDeletedItem({ actorUid: 'user-a', itemId: created.id });
    expect((await repository.getItem('user-a', created.id))?.deletedAt).toBeNull();
    await repository.softDeleteItem({ actorUid: 'user-a', itemId: created.id });
    await repository.purgeItem({ actorUid: 'user-a', itemId: created.id });
    expect(await repository.getItem('user-a', created.id)).toBeNull();
  });

  it('combines private item categories, custom units and tags with cache metadata', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const adminDb = adminContext.firestore() as unknown as Firestore;
      const audit = {
        ownerUid: 'user-a',
        archived: false,
        deletedAt: null,
        createdAt: FIXED_TIME,
        updatedAt: FIXED_TIME,
      };
      await Promise.all([
        setDoc(doc(adminDb, 'users/user-a/categories/pantry'), {
          ...audit,
          source: 'personal',
          kind: 'item',
          name: 'Despensa',
          normalizedName: 'despensa',
          sortOrder: 1,
        }),
        setDoc(doc(adminDb, 'users/user-a/units/bundle'), {
          ...audit,
          name: 'fardo',
          normalizedName: 'fardo',
          abbreviation: 'fd',
          isCustom: true,
          sortOrder: 1,
        }),
        setDoc(doc(adminDb, 'users/user-a/tags/breakfast'), {
          ...audit,
          name: 'Café da manhã',
          normalizedName: 'cafe da manha',
        }),
      ]);
    });

    const repository = new FirestorePersonalCatalogRepository(firestore('user-a'), 'user-a');
    const snapshot = await nextSnapshot<CatalogReferenceDataSnapshot>((observer) =>
      repository.watchReferenceData('user-a', observer),
    );

    expect(snapshot.data.personalCategories.map((category) => category.name)).toEqual(['Despensa']);
    expect(snapshot.data.personalUnits.map((unit) => unit.name)).toEqual(['fardo']);
    expect(snapshot.data.personalTags.map((tag) => tag.name)).toEqual(['Café da manhã']);
  });

  it('derives usage only from authoritative memberships and never scans inaccessible lists', async () => {
    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      const adminDb = adminContext.firestore() as unknown as Firestore;
      await Promise.all([
        setDoc(doc(adminDb, 'lists/accessible'), listDocument('user-a', 'Compras')),
        setDoc(doc(adminDb, 'lists/accessible/members/user-a'), {
          uid: 'user-a',
          role: 'owner',
          joinedAt: FIXED_TIME,
        }),
        setDoc(
          doc(adminDb, 'lists/accessible/items/rice'),
          listItemDocument('accessible', 'user-a', 'rice', 'Arroz'),
        ),
        setDoc(doc(adminDb, 'lists/private'), listDocument('user-b', 'Segredos')),
        setDoc(doc(adminDb, 'lists/private/members/user-b'), {
          uid: 'user-b',
          role: 'owner',
          joinedAt: FIXED_TIME,
        }),
        setDoc(
          doc(adminDb, 'lists/private/items/secret'),
          listItemDocument('private', 'user-b', 'secret', 'Produto secreto'),
        ),
      ]);
    });

    const repository = new FirestoreCatalogUsageRepository(firestore('user-a'), 'user-a');
    const snapshot = await nextSnapshot<CatalogUsageSnapshot>((observer) =>
      repository.watchUsage('user-a', observer),
    );

    expect(snapshot.signals).toEqual([
      expect.objectContaining({ catalogItemId: 'rice', itemNameSnapshot: 'Arroz' }),
    ]);
    expect(snapshot.signals.some((signal) => signal.itemNameSnapshot.includes('secreto'))).toBe(
      false,
    );
  });
});
