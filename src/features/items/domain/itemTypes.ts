import type {
  CatalogItem,
  Category,
  CompletedItemsBehavior,
  ListItem,
  ListRole,
  ListType,
  PersonalTag,
  Priority,
  SortMode,
  Unit,
  WishlistStatus,
} from '@/shared/types';

export const ITEM_COMPLETION_FILTERS = ['all', 'pending', 'completed'] as const;
export type ItemCompletionFilter = (typeof ITEM_COMPLETION_FILTERS)[number];

export const ITEM_GROUP_MODES = ['auto', 'none', 'category', 'target_person'] as const;
export type ItemGroupMode = (typeof ITEM_GROUP_MODES)[number];

export const UNCATEGORIZED_FILTER_ID = '__uncategorized__';

export interface ItemFilters {
  readonly query: string;
  readonly completion: ItemCompletionFilter;
  readonly categoryId: string | null;
  readonly priority: Priority | null;
  readonly wishlistStatus: WishlistStatus | null;
  readonly tag: string | null;
  readonly targetPerson: string | null;
  readonly storeId: string | null;
  readonly minimumPriceCents: number | null;
  readonly maximumPriceCents: number | null;
}

export const DEFAULT_ITEM_FILTERS: Readonly<ItemFilters> = Object.freeze({
  query: '',
  completion: 'all',
  categoryId: null,
  priority: null,
  wishlistStatus: null,
  tag: null,
  targetPerson: null,
  storeId: null,
  minimumPriceCents: null,
  maximumPriceCents: null,
});

export interface ListItemsHost {
  readonly id: string;
  readonly type: ListType;
  readonly sortMode: SortMode;
  readonly completedItemsBehavior?: CompletedItemsBehavior;
  readonly currentUserRole: ListRole;
}

export interface ItemCollectionMetadata {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface ItemReferenceData extends ItemCollectionMetadata {
  /** Active global and personal categories selectable by item forms. */
  readonly categories: readonly Category[];
  /** All personal categories, including archived/tombstoned entries, for settings. */
  readonly personalCategories: readonly Category[];
  readonly personalUnits: readonly Unit[];
  readonly personalTags: readonly PersonalTag[];
}

export interface ItemCatalogSnapshot extends ItemCollectionMetadata {
  readonly globalItems: readonly CatalogItem[];
  readonly personalItems: readonly CatalogItem[];
}

export interface ItemGroup {
  readonly key: string;
  readonly label: string;
  readonly items: readonly ListItem[];
}

export const ITEM_PRIORITY_LABELS = Object.freeze({
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
} satisfies Record<Priority, string>);

export const WISHLIST_STATUS_LABELS = Object.freeze({
  wanted: 'Desejado',
  researching: 'Pesquisando',
  planned: 'Planejado',
  purchased: 'Comprado',
  abandoned: 'Abandonado',
} satisfies Record<NonNullable<ListItem['wishlistStatus']>, string>);
