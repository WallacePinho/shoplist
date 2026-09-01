import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { UiProvider } from '@/app/providers';
import { listItemFixture } from '@/features/items/testing/itemTestUtils';
import { testListSummary, testTimestamp } from '@/features/lists/testing/listTestUtils';
import type { ListItem, PurchaseSession, PurchaseSessionItemRecord, Store } from '@/shared/types';

import type { ShoppingRepository } from '../application';
import { ShoppingFeatureProvider } from './ShoppingFeatureProvider';
import { ShoppingPanel } from './ShoppingPanel';
import { shoppingToaster } from './shoppingToaster';
import { StoresManager } from './StoresManager';

const timestamp = testTimestamp(1_800_000_000_000);

const store: Store = {
  id: 'store-a',
  ownerUid: 'owner-a',
  name: 'Carrefour Sulacap',
  normalizedName: 'carrefour sulacap',
  notes: null,
  archived: false,
  deletedAt: null,
  createdAt: timestamp,
  updatedAt: timestamp,
};

function session(overrides: Partial<PurchaseSession> = {}): PurchaseSession {
  return {
    id: 'session-a',
    listId: 'list-a',
    listNameSnapshot: 'Compras Agosto 2026',
    status: 'active',
    defaultStoreId: store.id,
    defaultStoreNameSnapshot: store.name,
    startedBy: 'owner-a',
    startedAt: timestamp,
    purchasedItemCount: 0,
    pendingItemCount: 0,
    finalizationState: 'none',
    materializedItemCount: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  };
}

function record(overrides: Partial<PurchaseSessionItemRecord> = {}): PurchaseSessionItemRecord {
  return {
    id: 'rice',
    listId: 'list-a',
    purchaseSessionId: 'session-a',
    listItemId: 'rice',
    productKey: 'global:rice',
    catalogSource: 'global',
    catalogItemId: 'rice',
    itemNameSnapshot: 'Arroz',
    categoryNameSnapshot: 'Alimentos',
    quantity: 1,
    unit: { name: 'pacote', abbreviation: 'pct' },
    purchased: true,
    paidUnitPriceCents: 3_190,
    paidTotalPriceCents: 3_190,
    storeOverrideId: null,
    storeOverrideNameSnapshot: null,
    updatedBy: 'owner-a',
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  };
}

function repositoryStub(
  options: {
    readonly activeSession?: PurchaseSession | null;
    readonly items?: readonly ListItem[];
    readonly records?: readonly PurchaseSessionItemRecord[];
  } = {},
  overrides: Partial<ShoppingRepository> = {},
): ShoppingRepository {
  const items = options.items ?? [
    listItemFixture({
      id: 'rice',
      listId: 'list-a',
      estimatedUnitPriceCents: 3_000,
      estimatedTotalPriceCents: 3_000,
    }),
    listItemFixture({
      id: 'milk',
      listId: 'list-a',
      productKey: 'global:milk',
      catalogItemId: 'milk',
      name: 'Leite',
      normalizedName: 'leite',
      estimatedUnitPriceCents: 500,
      estimatedTotalPriceCents: 500,
    }),
  ];
  return {
    watchStores: vi.fn<ShoppingRepository['watchStores']>((_actorUid, observer) => {
      observer.next({
        stores: [store],
        fromCache: false,
        hasPendingWrites: false,
      });
      return () => undefined;
    }),
    watchShoppingItems: vi.fn<ShoppingRepository['watchShoppingItems']>((_listId, observer) => {
      observer.next({ items, fromCache: false, hasPendingWrites: false });
      return () => undefined;
    }),
    watchActiveSession: vi.fn<ShoppingRepository['watchActiveSession']>((_listId, observer) => {
      observer.next({
        session: options.activeSession ?? null,
        fromCache: false,
        hasPendingWrites: false,
      });
      return () => undefined;
    }),
    watchSessionRecords: vi.fn<ShoppingRepository['watchSessionRecords']>(
      (_listId, _sessionId, observer) => {
        observer.next({
          records: options.records ?? [],
          fromCache: false,
          hasPendingWrites: false,
        });
        return () => undefined;
      },
    ),
    createStore: vi.fn(() => Promise.resolve(store)),
    updateStore: vi.fn(() => Promise.resolve()),
    setStoreArchived: vi.fn(() => Promise.resolve()),
    softDeleteStore: vi.fn(() => Promise.resolve()),
    restoreStore: vi.fn(() => Promise.resolve()),
    purgeStore: vi.fn(() => Promise.resolve()),
    startSession: vi.fn(() => Promise.resolve(session())),
    updatePurchaseItem: vi.fn(() => Promise.resolve()),
    cancelSession: vi.fn(() => Promise.resolve()),
    finalizeSession: vi.fn(() =>
      Promise.resolve({
        session: session({
          status: 'completed',
          completedBy: 'owner-a',
          completedAt: timestamp,
          finalizationState: 'ready',
        }),
        pendingListId: 'pending-list',
      }),
    ),
    ...overrides,
  };
}

function renderShopping(
  repository: ShoppingRepository,
  role: 'owner' | 'editor' | 'viewer' = 'owner',
) {
  return render(
    <UiProvider>
      <ShoppingFeatureProvider
        actorDisplayName="Wallace"
        actorUid={role === 'owner' ? 'owner-a' : `${role}-a`}
        repository={repository}
      >
        <ShoppingPanel
          list={testListSummary({
            id: 'list-a',
            ownerUid: 'owner-a',
            budgetCents: 7_000,
            currentUserRole: role,
          })}
        >
          <div>Planejamento injetado</div>
        </ShoppingPanel>
      </ShoppingFeatureProvider>
    </UiProvider>,
  );
}

afterEach(() => {
  act(() => shoppingToaster.remove());
});

describe('shopping UI flows', () => {
  it('starts an owner-only session with a private store snapshot', async () => {
    const user = userEvent.setup();
    const startSession = vi.fn<ShoppingRepository['startSession']>(() =>
      Promise.resolve(session()),
    );
    const repository = repositoryStub({}, { startSession });
    renderShopping(repository);

    await user.click((await screen.findAllByRole('button', { name: 'Iniciar compra' }))[0]!);
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Estabelecimento padrão' }),
      store.id,
    );
    await user.click(within(dialog).getByRole('button', { name: 'Iniciar compra' }));

    expect(startSession).toHaveBeenCalledWith({
      actorUid: 'owner-a',
      actorDisplayName: 'Wallace',
      listId: 'list-a',
      listName: 'Compras Agosto 2026',
      role: 'owner',
      defaultStoreId: store.id,
      defaultStoreNameSnapshot: store.name,
    });
  });

  it('lets an editor mark and price an item but keeps session lifecycle owner-only', async () => {
    const user = userEvent.setup();
    const updatePurchaseItem = vi.fn<ShoppingRepository['updatePurchaseItem']>(() =>
      Promise.resolve(),
    );
    const repository = repositoryStub(
      { activeSession: session(), records: [] },
      { updatePurchaseItem },
    );
    renderShopping(repository, 'editor');

    await user.click(await screen.findByRole('checkbox', { name: 'Marcar Arroz' }));
    expect(updatePurchaseItem).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUid: 'editor-a',
        listId: 'list-a',
        sessionId: 'session-a',
        purchased: true,
        paidUnitPriceCents: null,
        paidTotalPriceCents: null,
      }),
    );
    expect(screen.queryByRole('button', { name: 'Finalizar compra' })).not.toBeInTheDocument();

    const unitPrice = screen.getByRole('textbox', { name: 'Preço unitário de Leite' });
    fireEvent.change(unitPrice, { target: { value: '8,49' } });
    fireEvent.blur(unitPrice);
    await waitFor(() =>
      expect(updatePurchaseItem).toHaveBeenLastCalledWith(
        expect.objectContaining({
          actorUid: 'editor-a',
          paidUnitPriceCents: 849,
          paidTotalPriceCents: 849,
        }),
      ),
    );
  });

  it('preserves a manually entered total when marking an item without a unit price', async () => {
    const user = userEvent.setup();
    const updatePurchaseItem = vi.fn<ShoppingRepository['updatePurchaseItem']>(() =>
      Promise.resolve(),
    );
    const pricedOnlyByTotal = listItemFixture({
      id: 'rice',
      listId: 'list-a',
      paidUnitPriceCents: null,
      paidTotalPriceCents: 3_190,
      quantity: 2,
    });
    const repository = repositoryStub(
      { activeSession: session(), items: [pricedOnlyByTotal] },
      { updatePurchaseItem },
    );
    renderShopping(repository, 'editor');

    await user.click(await screen.findByRole('checkbox', { name: 'Marcar Arroz' }));

    expect(updatePurchaseItem).toHaveBeenCalledWith(
      expect.objectContaining({
        purchased: true,
        paidUnitPriceCents: 1_595,
        paidTotalPriceCents: 3_190,
      }),
    );
  });

  it('honours an explicit session-default store after an older item override', async () => {
    const itemWithOldOverride = listItemFixture({
      id: 'rice',
      listId: 'list-a',
      storeOverrideId: store.id,
      storeNameSnapshot: store.name,
    });
    const repository = repositoryStub({
      activeSession: session(),
      items: [itemWithOldOverride],
      records: [
        record({
          purchased: false,
          paidUnitPriceCents: null,
          paidTotalPriceCents: null,
          storeOverrideId: null,
          storeOverrideNameSnapshot: null,
        }),
      ],
    });
    renderShopping(repository, 'editor');

    expect(await screen.findByRole('combobox', { name: 'Estabelecimento de Arroz' })).toHaveValue(
      '',
    );
  });

  it('confirms pending-item handling and finalizes through the resumable repository protocol', async () => {
    const user = userEvent.setup();
    const finalizeSession = vi.fn<ShoppingRepository['finalizeSession']>(() =>
      Promise.resolve({
        session: session({ status: 'completed', finalizationState: 'ready' }),
        pendingListId: 'pending-list',
      }),
    );
    const repository = repositoryStub(
      { activeSession: session(), records: [record()] },
      { finalizeSession },
    );
    renderShopping(repository);

    await user.click(await screen.findByRole('button', { name: 'Finalizar compra' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(store.name)).toBeInTheDocument();
    expect(within(dialog).getByText('15 jan. 2027')).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByRole('combobox'), 'create_new_list');
    const pendingListName = within(dialog).getByRole('textbox', { name: 'Nome da nova lista' });
    await user.clear(pendingListName);
    await user.type(pendingListName, 'Compras pendentes');
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar finalização' }));

    await waitFor(() =>
      expect(finalizeSession).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUid: 'owner-a',
          resolution: 'create_new_list',
          pendingListName: 'Compras pendentes',
          hasPendingWrites: false,
        }),
        expect.any(Function),
      ),
    );
  });

  it('manages personal stores from the real settings surface', async () => {
    const user = userEvent.setup();
    const createStore = vi.fn<ShoppingRepository['createStore']>(() => Promise.resolve(store));
    const repository = repositoryStub({}, { createStore });
    render(
      <UiProvider>
        <ShoppingFeatureProvider actorUid="owner-a" repository={repository}>
          <StoresManager />
        </ShoppingFeatureProvider>
      </UiProvider>,
    );

    await user.click(await screen.findByRole('button', { name: 'Novo' }));
    await user.type(screen.getByRole('textbox', { name: 'Nome' }), 'Mercado Central');
    await user.type(screen.getByRole('textbox', { name: 'Observações' }), 'Aberto domingo');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(createStore).toHaveBeenCalledWith({
      actorUid: 'owner-a',
      name: 'Mercado Central',
      notes: 'Aberto domingo',
    });
  });
});
