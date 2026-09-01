import { mapErrorToMessage } from '@/shared/utils';

const TRUSTED_ITEM_ERROR_NAMES = new Set([
  'DeletedItemMutationError',
  'ItemEditorValidationError',
  'ItemPermissionError',
]);

/**
 * Only messages produced by item-domain errors may be shown verbatim. Errors
 * from Firebase, converters, browsers or unknown dependencies always pass
 * through the central safe mapper.
 */
export function mapItemErrorToMessage(error: unknown): string {
  if (
    error instanceof Error &&
    TRUSTED_ITEM_ERROR_NAMES.has(error.name) &&
    error.message.trim().length > 0
  ) {
    return error.message;
  }

  return mapErrorToMessage(error);
}
