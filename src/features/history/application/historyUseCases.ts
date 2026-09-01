import { normalizeSearchText } from '@/shared/utils';
import { entityIdSchema, nameSchema } from '@/shared/validation/primitives';

import type {
  HistoryRepository,
  ListPriceHistoryInput,
  ListPurchaseHistoryInput,
  ListPurchaseItemsInput,
} from './historyRepository';

export const DEFAULT_HISTORY_PAGE_SIZE = 20;
export const MAX_HISTORY_PAGE_SIZE = 50;

export function parseHistoryPageSize(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_HISTORY_PAGE_SIZE) {
    throw new RangeError(
      `A página do histórico deve ter entre 1 e ${MAX_HISTORY_PAGE_SIZE} itens.`,
    );
  }
  return value;
}

export function listPurchaseHistory(
  repository: HistoryRepository,
  input: ListPurchaseHistoryInput,
) {
  return repository.listPurchases({ ...input, pageSize: parseHistoryPageSize(input.pageSize) });
}

export function listPriceHistory(repository: HistoryRepository, input: ListPriceHistoryInput) {
  const searchTerm = normalizeSearchText(input.searchTerm ?? '');
  const productKey = input.productKey?.trim();
  if (searchTerm.length > 0 && productKey !== undefined) {
    throw new Error('Escolha busca textual ou produto, não ambos ao mesmo tempo.');
  }
  if (searchTerm.length > 120) {
    throw new Error('A busca no histórico deve ter no máximo 120 caracteres.');
  }
  if (productKey !== undefined && (productKey.length === 0 || productKey.length > 512)) {
    throw new Error('A referência do produto é inválida.');
  }
  return repository.listPrices({
    ...input,
    pageSize: parseHistoryPageSize(input.pageSize),
    searchTerm,
    productKey,
  });
}

export function listPurchaseHistoryItems(
  repository: HistoryRepository,
  input: ListPurchaseItemsInput,
) {
  entityIdSchema.parse(input.listId);
  entityIdSchema.parse(input.purchaseSessionId);
  if (input.cursor !== null && input.cursor !== undefined) {
    nameSchema.parse(input.cursor.itemNameSnapshot);
    entityIdSchema.parse(input.cursor.documentId);
  }
  return repository.listPurchaseItems({
    ...input,
    pageSize: parseHistoryPageSize(input.pageSize),
  });
}
