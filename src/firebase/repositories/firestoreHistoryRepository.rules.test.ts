import { readFileSync } from 'node:fs';

import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  setDoc,
  setLogLevel,
  Timestamp,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';

import { FirestoreHistoryRepository } from './firestoreHistoryRepository';

const PROJECT_ID = process.env.GCLOUD_PROJECT ?? 'shoplist-local';
const RULES = readFileSync(new URL('../../../firestore.rules', import.meta.url), 'utf8');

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

function repository(uid: string): FirestoreHistoryRepository {
  return new FirestoreHistoryRepository(firestore(uid), uid);
}

function at(isoDate: string): Timestamp {
  return Timestamp.fromDate(new Date(isoDate));
}

function listDocument(ownerUid: string): DocumentData {
  const createdAt = at('2026-01-01T12:00:00.000Z');
  return {
    name: 'Nome atual que não deve substituir snapshots',
    normalizedName: 'nome atual que nao deve substituir snapshots',
    type: 'shopping',
    ownerUid,
    status: 'active',
    sortMode: 'category',
    completedItemsBehavior: 'move_to_bottom',
    activePurchaseSessionId: null,
    deletedAt: null,
    createdBy: ownerUid,
    createdAt,
    updatedBy: ownerUid,
    updatedAt: createdAt,
  };
}

function memberDocument(uid: string, role: 'owner' | 'editor' | 'viewer'): DocumentData {
  return {
    uid,
    role,
    joinedAt: at('2026-01-01T12:00:00.000Z'),
    invitedBy: role === 'owner' ? null : 'owner-a',
    displayNameSnapshot: uid,
    photoURLSnapshot: null,
  };
}

function completedSessionDocument(
  listId: string,
  completedAt: Timestamp,
  overrides: DocumentData = {},
): DocumentData {
  return {
    listId,
    listNameSnapshot: `Snapshot ${listId}`,
    status: 'completed',
    defaultStoreId: 'old-store',
    defaultStoreNameSnapshot: 'Mercado preservado',
    startedBy: 'owner-a',
    startedAt: completedAt,
    completedBy: 'owner-a',
    completedByNameSnapshot: 'Wallace na época',
    completedAt,
    cancelledBy: null,
    cancelledAt: null,
    estimatedTotalCents: 3_000,
    paidTotalCents: 3_190,
    purchasedItemCount: 1,
    pendingItemCount: 0,
    finalizationState: 'ready',
    finalizationCommitId: `commit-${listId}-${completedAt.seconds}`,
    finalizationStartedAt: completedAt,
    pendingItemsResolution: 'keep_in_list',
    pendingListId: null,
    pendingListNameSnapshot: null,
    materializedItemCount: 1,
    createdAt: completedAt,
    updatedAt: completedAt,
    ...overrides,
  };
}

function priceRecordDocument(input: {
  readonly listId: string;
  readonly listItemId: string;
  readonly sessionId: string;
  readonly itemName: string;
  readonly normalizedName: string;
  readonly tokens: readonly string[];
  readonly purchasedAt: Timestamp;
  readonly productKey?: string;
  readonly totalPriceCents?: number | null;
}): DocumentData {
  const totalPriceCents = input.totalPriceCents === undefined ? 3_190 : input.totalPriceCents;
  return {
    listId: input.listId,
    listNameSnapshot: `Snapshot ${input.listId}`,
    listItemId: input.listItemId,
    purchaseSessionId: input.sessionId,
    finalizationCommitId: `commit-${input.sessionId}`,
    productKey: input.productKey ?? 'global:rice',
    catalogSource: 'global',
    catalogItemId: 'rice',
    itemNameSnapshot: input.itemName,
    normalizedItemName: input.normalizedName,
    searchTokens: [...input.tokens],
    searchPrefixes: input.tokens.flatMap((token) =>
      Array.from({ length: Math.min(token.length, 30) }, (_, index) => token.slice(0, index + 1)),
    ),
    categoryNameSnapshot: 'Alimentos',
    storeId: 'old-store',
    storeNameSnapshot: 'Mercado preservado',
    quantity: 1,
    unitSnapshot: 'pct',
    unitPriceCents: totalPriceCents,
    priceKnown: totalPriceCents !== null,
    totalPriceCents,
    purchasedAt: input.purchasedAt,
    recordedBy: 'owner-a',
  };
}

async function seedList(
  listId: string,
  members: Readonly<Record<string, 'owner' | 'editor' | 'viewer'>>,
) {
  await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
    const adminDb = adminContext.firestore() as unknown as Firestore;
    await setDoc(doc(adminDb, `lists/${listId}`), listDocument('owner-a'));
    await Promise.all(
      Object.entries(members).map(([uid, role]) =>
        setDoc(doc(adminDb, `lists/${listId}/members/${uid}`), memberDocument(uid, role)),
      ),
    );
  });
}

async function seedDocument(path: string, value: DocumentData): Promise<void> {
  await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
    await setDoc(doc(adminContext.firestore(), path), value);
  });
}

beforeAll(async () => {
  setLogLevel('silent');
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

describe('FirestoreHistoryRepository under Security Rules', () => {
  it('merges authorized purchases by date with stable cross-list cursors and immutable snapshots', async () => {
    await Promise.all([
      seedList('list-a', { 'owner-a': 'owner' }),
      seedList('list-b', { 'owner-a': 'owner' }),
      seedList('private-c', { 'owner-c': 'owner' }),
    ]);
    await Promise.all([
      seedDocument(
        'lists/list-a/purchaseSessions/a-new',
        completedSessionDocument('list-a', at('2026-08-15T12:00:00.000Z'), {
          listNameSnapshot: 'Compras Agosto',
        }),
      ),
      seedDocument(
        'lists/list-a/purchaseSessions/a-old',
        completedSessionDocument('list-a', at('2026-06-15T12:00:00.000Z')),
      ),
      seedDocument(
        'lists/list-b/purchaseSessions/b-middle',
        completedSessionDocument('list-b', at('2026-07-15T12:00:00.000Z')),
      ),
      seedDocument(
        'lists/private-c/purchaseSessions/hidden',
        completedSessionDocument('private-c', at('2026-09-15T12:00:00.000Z')),
      ),
    ]);

    const source = repository('owner-a');
    const first = await source.listPurchases({ actorUid: 'owner-a', pageSize: 2 });
    expect(first.purchases.map((purchase) => purchase.id)).toEqual(['a-new', 'b-middle']);
    expect(first.purchases[0]).toMatchObject({
      listNameSnapshot: 'Compras Agosto',
      defaultStoreNameSnapshot: 'Mercado preservado',
      completedByNameSnapshot: 'Wallace na época',
    });
    expect(first.nextCursor).not.toBeNull();

    const second = await source.listPurchases({
      actorUid: 'owner-a',
      pageSize: 2,
      cursor: first.nextCursor,
    });
    expect(second.purchases.map((purchase) => purchase.id)).toEqual(['a-old']);
    expect(second.nextCursor).toBeNull();
  });

  it('searches every normalized token and scans past broad prefix false positives', async () => {
    await Promise.all([
      seedList('list-a', { 'owner-a': 'owner' }),
      seedList('private-c', { 'owner-c': 'owner' }),
    ]);
    await Promise.all([
      seedDocument(
        'lists/list-a/priceRecords/s-white',
        priceRecordDocument({
          listId: 'list-a',
          listItemId: 'white',
          sessionId: 's',
          itemName: 'Arroz Branco',
          normalizedName: 'arroz branco',
          tokens: ['arroz', 'branco'],
          purchasedAt: at('2026-08-15T12:00:00.000Z'),
        }),
      ),
      seedDocument(
        'lists/list-a/priceRecords/s-parboiled',
        priceRecordDocument({
          listId: 'list-a',
          listItemId: 'parboiled',
          sessionId: 's',
          itemName: 'Arroz Parboilizado',
          normalizedName: 'arroz parboilizado',
          tokens: ['arroz', 'parboilizado'],
          purchasedAt: at('2026-08-14T12:00:00.000Z'),
        }),
      ),
      seedDocument(
        'lists/list-a/priceRecords/s-integral',
        priceRecordDocument({
          listId: 'list-a',
          listItemId: 'integral',
          sessionId: 's',
          itemName: 'Arroz Integral',
          normalizedName: 'arroz integral',
          tokens: ['arroz', 'integral'],
          purchasedAt: at('2026-08-13T12:00:00.000Z'),
        }),
      ),
      seedDocument(
        'lists/private-c/priceRecords/s-hidden',
        priceRecordDocument({
          listId: 'private-c',
          listItemId: 'hidden',
          sessionId: 's',
          itemName: 'Arroz Integral secreto',
          normalizedName: 'arroz integral secreto',
          tokens: ['arroz', 'integral', 'secreto'],
          purchasedAt: at('2026-08-20T12:00:00.000Z'),
        }),
      ),
    ]);

    const page = await repository('owner-a').listPrices({
      actorUid: 'owner-a',
      pageSize: 1,
      searchTerm: '  ARR intégr ',
    });
    expect(page.records.map((record) => record.itemNameSnapshot)).toEqual(['Arroz Integral']);
    expect(page.nextCursor).toBeNull();
  });

  it('paginates immutable purchase item snapshots alphabetically', async () => {
    await seedList('list-a', { 'owner-a': 'owner', 'viewer-b': 'viewer' });
    await Promise.all(
      [
        ['alpha', 'Arroz'],
        ['beta', 'Banana'],
        ['gamma', 'Café'],
      ].map(([itemId, itemName], index) =>
        seedDocument(
          `lists/list-a/priceRecords/session-a_${itemId}`,
          priceRecordDocument({
            listId: 'list-a',
            listItemId: itemId ?? '',
            sessionId: 'session-a',
            itemName: itemName ?? '',
            normalizedName: itemName?.toLocaleLowerCase('pt-BR') ?? '',
            tokens: [itemName?.toLocaleLowerCase('pt-BR') ?? ''],
            purchasedAt: at(`2026-08-${String(10 + index).padStart(2, '0')}T12:00:00.000Z`),
          }),
        ),
      ),
    );

    const viewer = repository('viewer-b');
    const first = await viewer.listPurchaseItems({
      actorUid: 'viewer-b',
      listId: 'list-a',
      purchaseSessionId: 'session-a',
      pageSize: 2,
    });
    expect(first.records.map((record) => record.itemNameSnapshot)).toEqual(['Arroz', 'Banana']);
    expect(first.nextCursor).not.toBeNull();
    const second = await viewer.listPurchaseItems({
      actorUid: 'viewer-b',
      listId: 'list-a',
      purchaseSessionId: 'session-a',
      pageSize: 2,
      cursor: first.nextCursor,
    });
    expect(second.records.map((record) => record.itemNameSnapshot)).toEqual(['Café']);
    await expect(
      repository('outsider').listPurchaseItems({
        actorUid: 'outsider',
        listId: 'list-a',
        purchaseSessionId: 'session-a',
        pageSize: 2,
      }),
    ).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('treats Rules as authoritative when membership is revoked between pages', async () => {
    await seedList('list-a', { 'owner-a': 'owner', 'viewer-b': 'viewer' });
    await Promise.all([
      seedDocument(
        'lists/list-a/purchaseSessions/new',
        completedSessionDocument('list-a', at('2026-08-15T12:00:00.000Z')),
      ),
      seedDocument(
        'lists/list-a/purchaseSessions/old',
        completedSessionDocument('list-a', at('2026-07-15T12:00:00.000Z')),
      ),
    ]);
    const viewer = repository('viewer-b');
    const first = await viewer.listPurchases({ actorUid: 'viewer-b', pageSize: 1 });
    expect(first.nextCursor).not.toBeNull();

    await testEnvironment.withSecurityRulesDisabled(async (adminContext) => {
      await deleteDoc(doc(adminContext.firestore(), 'lists/list-a/members/viewer-b'));
    });
    const second = await viewer.listPurchases({
      actorUid: 'viewer-b',
      pageSize: 1,
      cursor: first.nextCursor,
    });
    expect(second.purchases).toEqual([]);
    expect(second.nextCursor).toBeNull();
  });
});
