import { readFileSync } from 'node:fs';

import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, Timestamp, writeBatch, type DocumentData, type Firestore } from 'firebase/firestore';

import { buildSearchIndex } from '@/shared/utils';

import {
  FirestoreSearchAuthorizationError,
  FirestoreSearchService,
} from './firestoreSearchService';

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

function listData(ownerUid: string, name: string): DocumentData {
  const search = buildSearchIndex(name);
  return {
    name,
    normalizedName: search.normalizedText,
    searchTokens: search.tokens,
    searchPrefixes: search.prefixes,
    description: 'Lista de pães e produtos da padaria',
    type: 'shopping',
    categoryId: null,
    categoryNameSnapshot: 'Casa',
    ownerUid,
    status: 'active',
    budgetCents: null,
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

function memberData(uid: string, joinedAt = FIXED_TIME): DocumentData {
  return {
    uid,
    role: 'owner',
    joinedAt,
    invitedBy: null,
    displayNameSnapshot: uid,
    photoURLSnapshot: null,
  };
}

function globalCatalogData(name: string, aliases: readonly string[]): DocumentData {
  const search = buildSearchIndex(name, aliases);
  return {
    source: 'global',
    name,
    normalizedName: search.normalizedText,
    categoryId: null,
    defaultUnit: { id: null, name: 'pacote', abbreviation: 'pct' },
    tags: [],
    basedOnGlobalItemId: null,
    aliases,
    searchTokens: search.tokens,
    searchPrefixes: search.prefixes,
    favorite: false,
    archived: false,
    deletedAt: null,
  };
}

function personalCatalogData(ownerUid: string, name: string): DocumentData {
  const search = buildSearchIndex(name, ['padaria artesanal']);
  return {
    source: 'personal',
    ownerUid,
    name,
    normalizedName: search.normalizedText,
    categoryId: null,
    defaultUnit: { id: null, name: 'unidade', abbreviation: 'un' },
    tags: ['padaria'],
    basedOnGlobalItemId: null,
    aliases: ['padaria artesanal'],
    searchTokens: search.tokens,
    searchPrefixes: search.prefixes,
    favorite: true,
    archived: false,
    deletedAt: null,
    createdAt: FIXED_TIME,
    updatedAt: FIXED_TIME,
  };
}

function priceRecordData(listId: string, recordedBy: string, itemName: string): DocumentData {
  const search = buildSearchIndex(itemName);
  return {
    listId,
    listNameSnapshot: listId === 'allowed-list' ? 'Pães da semana' : 'Lista secreta',
    listItemId: 'bread-item',
    purchaseSessionId: 'session-a',
    finalizationCommitId: 'commit-a',
    productKey: 'global:bread',
    catalogSource: 'global',
    catalogItemId: 'bread',
    itemNameSnapshot: itemName,
    normalizedItemName: search.normalizedText,
    searchTokens: search.tokens,
    searchPrefixes: search.prefixes,
    categoryNameSnapshot: 'Padaria',
    storeId: null,
    storeNameSnapshot: 'Mercado Central',
    quantity: 1,
    unitSnapshot: 'pacote',
    unitPriceCents: 1_299,
    priceKnown: true,
    totalPriceCents: 1_299,
    purchasedAt: FIXED_TIME,
    recordedBy,
  };
}

async function seedDocuments(documents: Readonly<Record<string, DocumentData>>): Promise<void> {
  await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
    const adminFirestore = adminContext.firestore();
    const batch = writeBatch(adminFirestore);
    for (const [path, data] of Object.entries(documents)) {
      batch.set(doc(adminFirestore, path), data);
    }
    await batch.commit();
  });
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

describe('FirestoreSearchService with Security Rules', () => {
  it('combines only authorized lists, own catalog and authorized immutable history', async () => {
    await seedDocuments({
      'lists/allowed-list': listData('user-a', 'Pão da semana'),
      'lists/allowed-list/members/user-a': memberData('user-a'),
      'lists/allowed-list/priceRecords/session-a_bread-item': priceRecordData(
        'allowed-list',
        'user-a',
        'Pão de Açúcar',
      ),
      'lists/secret-list': listData('user-b', 'Pão secreto'),
      'lists/secret-list/members/user-b': memberData('user-b'),
      'lists/secret-list/priceRecords/session-a_bread-item': priceRecordData(
        'secret-list',
        'user-b',
        'Pão secreto',
      ),
      'globalCatalog/bread': globalCatalogData('Pão de Açúcar', ['padaria']),
      'users/user-a/personalCatalog/artisan-bread': personalCatalogData('user-a', 'Pão artesanal'),
      'users/user-b/personalCatalog/secret-bread': personalCatalogData('user-b', 'Pão secreto'),
    });
    const service = new FirestoreSearchService(firestore('user-a'), 'user-a');

    const page = await service.search({ actorUid: 'user-a', query: 'PÃO', pageSize: 8 });

    expect(page.lists.results.map((result) => result.id)).toEqual(['allowed-list']);
    expect(page.catalog.results.map((result) => `${result.source}:${result.id}`)).toEqual(
      expect.arrayContaining(['personal:artisan-bread', 'global:bread']),
    );
    expect(page.catalog.results.some((result) => result.id === 'secret-bread')).toBe(false);
    expect(page.history.results).toHaveLength(1);
    expect(page.history.results[0]?.listId).toBe('allowed-list');
  });

  it('finds catalog aliases and continues from personal to global with stable cursors', async () => {
    await seedDocuments({
      'globalCatalog/bread': globalCatalogData('Pão de Açúcar', ['padaria']),
      'users/user-a/personalCatalog/artisan-bread': personalCatalogData('user-a', 'Pão artesanal'),
    });
    const service = new FirestoreSearchService(firestore('user-a'), 'user-a');

    const first = await service.search({ actorUid: 'user-a', query: 'pad', pageSize: 1 });
    expect(first.catalog.results.map((result) => result.id)).toEqual(['artisan-bread']);
    expect(first.catalog.nextCursor).not.toBeNull();
    if (first.catalog.nextCursor === null) throw new Error('Cursor esperado.');
    const continued = await service.continueSearch({
      actorUid: 'user-a',
      query: 'pad',
      pageSize: 1,
      continuation: { section: 'catalog', cursor: first.catalog.nextCursor },
    });

    expect(continued.section).toBe('catalog');
    if (continued.section !== 'catalog') throw new Error('Seção inesperada.');
    expect(continued.page.results.map((result) => result.id)).toEqual(['bread']);
    expect(continued.page.nextCursor).toBeNull();
  });

  it('paginates list discovery and history independently without skipping authorized results', async () => {
    const olderTime = Timestamp.fromDate(new Date('2026-07-15T12:00:00.000Z'));
    const olderMembership = Timestamp.fromDate(new Date('2026-08-14T12:00:00.000Z'));
    await seedDocuments({
      'lists/bread-list-new': listData('user-a', 'Pão semanal'),
      'lists/bread-list-new/members/user-a': memberData('user-a'),
      'lists/bread-list-new/priceRecords/session-new_bread-item': priceRecordData(
        'bread-list-new',
        'user-a',
        'Pão integral',
      ),
      'lists/bread-list-new/priceRecords/session-old_bread-item': {
        ...priceRecordData('bread-list-new', 'user-a', 'Pão integral'),
        purchaseSessionId: 'session-old',
        purchasedAt: olderTime,
      },
      'lists/bread-list-old': listData('user-a', 'Pão mensal'),
      'lists/bread-list-old/members/user-a': memberData('user-a', olderMembership),
    });
    const service = new FirestoreSearchService(firestore('user-a'), 'user-a');

    const first = await service.search({ actorUid: 'user-a', query: 'pao', pageSize: 1 });
    expect(first.lists.results).toHaveLength(1);
    expect(first.lists.nextCursor).not.toBeNull();
    expect(first.history.results.map((result) => result.id)).toEqual(['session-new_bread-item']);
    expect(first.history.nextCursor).not.toBeNull();

    if (first.lists.nextCursor === null || first.history.nextCursor === null) {
      throw new Error('Cursores independentes eram esperados.');
    }
    const nextLists = await service.continueSearch({
      actorUid: 'user-a',
      query: 'pao',
      pageSize: 1,
      continuation: { section: 'lists', cursor: first.lists.nextCursor },
    });
    const nextHistory = await service.continueSearch({
      actorUid: 'user-a',
      query: 'pao',
      pageSize: 1,
      continuation: { section: 'history', cursor: first.history.nextCursor },
    });

    expect(nextLists.section).toBe('lists');
    if (nextLists.section !== 'lists') throw new Error('Seção de listas esperada.');
    expect(nextLists.page.results).toHaveLength(1);
    expect(
      new Set([...first.lists.results, ...nextLists.page.results].map((result) => result.id)),
    ).toEqual(new Set(['bread-list-new', 'bread-list-old']));
    expect(nextHistory.section).toBe('history');
    if (nextHistory.section !== 'history') throw new Error('Seção de histórico esperada.');
    expect(nextHistory.page.results.map((result) => result.id)).toEqual(['session-old_bread-item']);
    expect(nextHistory.page.nextCursor).toBeNull();
  });

  it('rejects actor substitution before issuing any reads', async () => {
    const service = new FirestoreSearchService(firestore('user-a'), 'user-a');
    await expect(
      service.search({ actorUid: 'user-b', query: 'pao', pageSize: 8 }),
    ).rejects.toBeInstanceOf(FirestoreSearchAuthorizationError);
  });
});
