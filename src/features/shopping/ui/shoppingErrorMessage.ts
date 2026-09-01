import { mapErrorToMessage } from '@/shared/utils';

const TRUSTED_SHOPPING_ERROR_NAMES = new Set([
  'ShoppingPermissionError',
  'ShoppingPendingWritesError',
  'FirestoreShoppingAuthorizationError',
  'FirestoreShoppingConflictError',
  'FirestoreShoppingOfflineError',
]);

/**
 * Shopping errors describe actionable domain conflicts (for example, an
 * already-active session). Only locally defined error classes may surface
 * their message; unknown/Firebase errors still use the central safe mapper.
 */
export function mapShoppingErrorToMessage(error: unknown): string {
  if (
    error instanceof Error &&
    TRUSTED_SHOPPING_ERROR_NAMES.has(error.name) &&
    error.message.trim().length > 0
  ) {
    return error.message;
  }
  return mapErrorToMessage(error);
}
