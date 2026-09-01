import { hasListPermission } from '@/features/sharing/domain';
import type { ListRole, PurchaseSessionItemRecord, Store } from '@/shared/types';
import { storeInputSchema } from '@/shared/validation';
import {
  entityIdSchema,
  nameSchema,
  nonNegativeCentsSchema,
  quantitySchema,
} from '@/shared/validation/primitives';

import { resolveSessionItemPrices } from '../domain';
import type {
  CancelPurchaseSessionCommand,
  FinalizePurchaseSessionCommand,
  PurchaseFinalizationProgress,
  PurchaseFinalizationResult,
  ShoppingRepository,
  StartPurchaseSessionCommand,
  StoreCommand,
  UpdatePurchaseItemCommand,
  UpdateStoreCommand,
} from './shoppingRepository';

export class ShoppingPermissionError extends Error {
  constructor(message = 'Você não tem permissão para executar esta ação de compra.') {
    super(message);
    this.name = 'ShoppingPermissionError';
  }
}

export class ShoppingPendingWritesError extends Error {
  constructor() {
    super('Aguarde a sincronização das alterações antes de finalizar a compra.');
    this.name = 'ShoppingPendingWritesError';
  }
}

function assertRole(
  role: ListRole,
  permission: 'purchase:start' | 'purchase:participate' | 'purchase:complete',
) {
  if (!hasListPermission(role, permission)) throw new ShoppingPermissionError();
}

function parsedStore(command: StoreCommand): StoreCommand {
  const parsed = storeInputSchema.parse(command);
  return {
    actorUid: entityIdSchema.parse(command.actorUid),
    name: parsed.name,
    notes: parsed.notes ?? null,
  };
}

export function createPersonalStore(
  repository: ShoppingRepository,
  command: StoreCommand,
): Promise<Store> {
  return repository.createStore(parsedStore(command));
}

export function updatePersonalStore(
  repository: ShoppingRepository,
  command: UpdateStoreCommand,
): Promise<void> {
  const parsed = parsedStore(command);
  return repository.updateStore({ ...parsed, storeId: entityIdSchema.parse(command.storeId) });
}

export function startPurchaseSession(
  repository: ShoppingRepository,
  command: StartPurchaseSessionCommand,
) {
  assertRole(command.role, 'purchase:start');
  return repository.startSession({
    ...command,
    actorUid: entityIdSchema.parse(command.actorUid),
    actorDisplayName:
      command.actorDisplayName === null ? null : nameSchema.parse(command.actorDisplayName),
    listId: entityIdSchema.parse(command.listId),
    listName: nameSchema.parse(command.listName),
    defaultStoreId:
      command.defaultStoreId === null ? null : entityIdSchema.parse(command.defaultStoreId),
    defaultStoreNameSnapshot:
      command.defaultStoreNameSnapshot === null
        ? null
        : nameSchema.parse(command.defaultStoreNameSnapshot),
  });
}

export function savePurchaseItem(
  repository: ShoppingRepository,
  input: Omit<UpdatePurchaseItemCommand, 'paidUnitPriceCents' | 'paidTotalPriceCents'> & {
    readonly unitPriceCents: number | null;
    readonly totalPriceCents: number | null;
    readonly editedPrice: 'unit' | 'total';
  },
): Promise<void> {
  assertRole(input.role, 'purchase:participate');
  const quantity = quantitySchema.parse(input.quantity);
  const unitPriceCents =
    input.unitPriceCents === null ? null : nonNegativeCentsSchema.parse(input.unitPriceCents);
  const totalPriceCents =
    input.totalPriceCents === null ? null : nonNegativeCentsSchema.parse(input.totalPriceCents);
  const prices = resolveSessionItemPrices(
    { quantity, unitPriceCents, totalPriceCents },
    input.editedPrice,
  );
  return repository.updatePurchaseItem({
    actorUid: entityIdSchema.parse(input.actorUid),
    listId: entityIdSchema.parse(input.listId),
    sessionId: entityIdSchema.parse(input.sessionId),
    role: input.role,
    item: input.item,
    existingRecord: input.existingRecord,
    purchased: input.purchased,
    quantity,
    ...prices,
    storeOverrideId:
      input.storeOverrideId === null ? null : entityIdSchema.parse(input.storeOverrideId),
    storeOverrideNameSnapshot:
      input.storeOverrideNameSnapshot === null
        ? null
        : nameSchema.parse(input.storeOverrideNameSnapshot),
  });
}

export function cancelPurchaseSession(
  repository: ShoppingRepository,
  command: CancelPurchaseSessionCommand,
): Promise<void> {
  assertRole(command.role, 'purchase:complete');
  return repository.cancelSession({
    ...command,
    actorUid: entityIdSchema.parse(command.actorUid),
    listId: entityIdSchema.parse(command.listId),
    sessionId: entityIdSchema.parse(command.sessionId),
  });
}

export function finalizePurchaseSession(
  repository: ShoppingRepository,
  command: FinalizePurchaseSessionCommand,
  onProgress?: (progress: PurchaseFinalizationProgress) => void,
): Promise<PurchaseFinalizationResult> {
  assertRole(command.role, 'purchase:complete');
  if (command.hasPendingWrites) throw new ShoppingPendingWritesError();
  const parsed: FinalizePurchaseSessionCommand = {
    ...command,
    actorUid: entityIdSchema.parse(command.actorUid),
    actorDisplayName:
      command.actorDisplayName === null ? null : nameSchema.parse(command.actorDisplayName),
    listId: entityIdSchema.parse(command.listId),
    listName: nameSchema.parse(command.listName),
    sessionId: entityIdSchema.parse(command.sessionId),
    pendingListName:
      command.pendingListName === undefined ? undefined : nameSchema.parse(command.pendingListName),
  };
  if (parsed.resolution === 'create_new_list' && parsed.pendingListName === undefined) {
    throw new Error('Informe um nome para a nova lista de itens pendentes.');
  }
  return repository.finalizeSession(parsed, onProgress);
}

export function findRecordForItem(
  records: readonly PurchaseSessionItemRecord[],
  itemId: string,
): PurchaseSessionItemRecord | null {
  return records.find((record) => record.listItemId === itemId) ?? null;
}
