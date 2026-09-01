import type { AuditFields, CatalogSource, DomainTimestamp, SoftDeletable } from './common';

export const LIST_TYPES = ['shopping', 'wishlist', 'gift', 'home', 'generic'] as const;

export type ListType = (typeof LIST_TYPES)[number];

export const LIST_STATUSES = ['active', 'completed', 'archived'] as const;
export type ListStatus = (typeof LIST_STATUSES)[number];

export const COMPLETED_ITEMS_BEHAVIORS = ['move_to_bottom', 'keep_position', 'collapse'] as const;

export type CompletedItemsBehavior = (typeof COMPLETED_ITEMS_BEHAVIORS)[number];

export const SORT_MODES = ['category', 'alphabetical', 'created_at', 'priority', 'manual'] as const;

export type SortMode = (typeof SORT_MODES)[number];

export const PRIORITIES = ['low', 'medium', 'high'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const WISHLIST_STATUSES = [
  'wanted',
  'researching',
  'planned',
  'purchased',
  'abandoned',
] as const;

export type WishlistStatus = (typeof WISHLIST_STATUSES)[number];

export interface UnitReference {
  id?: string | null;
  name: string;
  abbreviation: string;
}

export interface ItemLink {
  id: string;
  label?: string | null;
  url: string;
}

export const RECURRENCE_TYPES = ['weekly', 'monthly'] as const;
export type RecurrenceType = (typeof RECURRENCE_TYPES)[number];

export type RecurrenceConfig =
  | {
      type: 'weekly';
      interval: number;
    }
  | {
      type: 'monthly';
      interval: number;
    };

export interface AppList extends AuditFields, SoftDeletable {
  id: string;
  name: string;
  normalizedName: string;
  searchTokens?: string[];
  searchPrefixes?: string[];
  description?: string | null;
  type: ListType;
  categoryId?: string | null;
  /** Needed by members who cannot read the owner's private category. */
  categoryNameSnapshot?: string | null;
  ownerUid: string;
  status: ListStatus;
  budgetCents?: number | null;
  sortMode: SortMode;
  completedItemsBehavior?: CompletedItemsBehavior;
  activePurchaseSessionId?: string | null;
}

export interface ListItem extends AuditFields, SoftDeletable {
  id: string;
  listId: string;
  /** Stable product identity preserved across catalog edits and list duplication. */
  productKey: string;
  catalogSource?: CatalogSource | null;
  catalogItemId?: string | null;
  name: string;
  normalizedName: string;
  categoryId?: string | null;
  categoryNameSnapshot?: string | null;
  quantity?: number | null;
  unit?: UnitReference | null;
  notes?: string | null;
  priority?: Priority | null;
  tags?: string[];
  estimatedUnitPriceCents?: number | null;
  estimatedTotalPriceCents?: number | null;
  paidUnitPriceCents?: number | null;
  paidTotalPriceCents?: number | null;
  storeOverrideId?: string | null;
  storeNameSnapshot?: string | null;
  targetPerson?: string | null;
  links?: ItemLink[];
  recurring?: RecurrenceConfig | null;
  wishlistStatus?: WishlistStatus | null;
  completed: boolean;
  completedAt?: DomainTimestamp | null;
  completedBy?: string | null;
  sortOrder?: number;
}

export interface ListTemplateItem {
  name: string;
  categoryId?: string | null;
  categoryNameSnapshot?: string | null;
  quantity?: number | null;
  unit?: UnitReference | null;
  recurring?: RecurrenceConfig | null;
}

/** Templates are initial configurations; they never introduce a new list type. */
export interface ListTemplate {
  id: string;
  name: string;
  description?: string | null;
  listType: ListType;
  suggestedSortMode?: SortMode;
  items: readonly ListTemplateItem[];
}

export interface DuplicateListSelection {
  sourceListId: string;
  newName: string;
  selectedItemIds: readonly string[];
  copyMembers: boolean;
}
