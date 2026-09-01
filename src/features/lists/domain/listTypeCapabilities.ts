import type { CompletedItemsBehavior, ListType, SortMode } from '../../../shared/types';

export type ListPrimaryGrouping = 'category' | 'target_person' | 'none';

export interface ListTypeCapabilities {
  readonly supportsPurchaseSessions: boolean;
  readonly supportsBudget: boolean;
  readonly supportsTargetPerson: boolean;
  readonly supportsWishlistStatus: boolean;
  readonly supportsPriority: boolean;
  readonly supportsLinks: boolean;
  readonly supportsPrices: boolean;
  readonly supportsStores: boolean;
  readonly supportsRecurrence: boolean;
  readonly supportsCategoryGrouping: boolean;
  readonly defaultSortMode: SortMode;
  readonly defaultCompletedItemsBehavior: CompletedItemsBehavior;
  readonly primaryGrouping: ListPrimaryGrouping;
  readonly availableSortModes: readonly SortMode[];
}

const ALL_SORT_MODES = Object.freeze<readonly SortMode[]>([
  'category',
  'alphabetical',
  'created_at',
  'priority',
  'manual',
]);

const BASE_CAPABILITIES = {
  supportsBudget: true,
  supportsPriority: true,
  supportsLinks: true,
  supportsPrices: true,
  supportsStores: true,
  supportsRecurrence: true,
  supportsCategoryGrouping: true,
  defaultCompletedItemsBehavior: 'move_to_bottom',
  availableSortModes: ALL_SORT_MODES,
} as const satisfies Partial<ListTypeCapabilities>;

function defineCapabilities(capabilities: ListTypeCapabilities): Readonly<ListTypeCapabilities> {
  return Object.freeze(capabilities);
}

/**
 * Single source of truth for behavior that varies by list type.
 *
 * A capability controls whether the domain supports a field or flow. Visual
 * emphasis remains a presentation concern and should not be encoded here.
 */
export const listTypeCapabilities = Object.freeze({
  shopping: defineCapabilities({
    ...BASE_CAPABILITIES,
    supportsPurchaseSessions: true,
    supportsTargetPerson: false,
    supportsWishlistStatus: false,
    defaultSortMode: 'category',
    primaryGrouping: 'category',
  }),
  wishlist: defineCapabilities({
    ...BASE_CAPABILITIES,
    supportsPurchaseSessions: false,
    supportsTargetPerson: false,
    supportsWishlistStatus: true,
    defaultSortMode: 'priority',
    primaryGrouping: 'none',
  }),
  gift: defineCapabilities({
    ...BASE_CAPABILITIES,
    supportsPurchaseSessions: false,
    supportsTargetPerson: true,
    supportsWishlistStatus: false,
    defaultSortMode: 'created_at',
    primaryGrouping: 'target_person',
  }),
  home: defineCapabilities({
    ...BASE_CAPABILITIES,
    supportsPurchaseSessions: false,
    supportsTargetPerson: false,
    supportsWishlistStatus: false,
    defaultSortMode: 'category',
    primaryGrouping: 'category',
  }),
  generic: defineCapabilities({
    ...BASE_CAPABILITIES,
    supportsPurchaseSessions: false,
    supportsTargetPerson: false,
    supportsWishlistStatus: false,
    defaultSortMode: 'created_at',
    primaryGrouping: 'none',
  }),
} satisfies Record<ListType, Readonly<ListTypeCapabilities>>);

export type BooleanListTypeCapability = {
  [Key in keyof ListTypeCapabilities]: ListTypeCapabilities[Key] extends boolean ? Key : never;
}[keyof ListTypeCapabilities];

export function getListTypeCapabilities(listType: ListType): Readonly<ListTypeCapabilities> {
  return listTypeCapabilities[listType];
}

export function supportsListCapability(
  listType: ListType,
  capability: BooleanListTypeCapability,
): boolean {
  return listTypeCapabilities[listType][capability];
}

export function isSortModeAvailable(listType: ListType, sortMode: SortMode): boolean {
  return listTypeCapabilities[listType].availableSortModes.includes(sortMode);
}
