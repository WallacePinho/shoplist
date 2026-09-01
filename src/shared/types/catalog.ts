import type { CatalogSource, DomainTimestamp, SoftDeletable } from './common';
import type { UnitReference } from './list';

export const CATEGORY_KINDS = ['list', 'item'] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

export interface Category extends SoftDeletable {
  id: string;
  kind: CategoryKind;
  source: CatalogSource;
  ownerUid?: string;
  name: string;
  normalizedName: string;
  sortOrder?: number;
  archived: boolean;
  createdAt?: DomainTimestamp;
  updatedAt?: DomainTimestamp;
}

export interface CatalogItem {
  id: string;
  source: CatalogSource;
  /** Present only for personal catalog entries. */
  ownerUid?: string;
  name: string;
  normalizedName: string;
  categoryId?: string | null;
  defaultUnit?: UnitReference | null;
  tags?: string[];
  basedOnGlobalItemId?: string | null;
  aliases?: string[];
  searchTokens?: string[];
  searchPrefixes?: string[];
  favorite?: boolean;
  archived: boolean;
  deletedAt?: DomainTimestamp | null;
  createdAt?: DomainTimestamp;
  updatedAt?: DomainTimestamp;
}

export interface Unit extends SoftDeletable {
  id: string;
  ownerUid?: string;
  name: string;
  normalizedName: string;
  abbreviation: string;
  isCustom: boolean;
  archived: boolean;
  sortOrder?: number;
  createdAt?: DomainTimestamp;
  updatedAt?: DomainTimestamp;
}

export interface PersonalTag extends SoftDeletable {
  id: string;
  ownerUid: string;
  name: string;
  normalizedName: string;
  archived: boolean;
  createdAt: DomainTimestamp;
  updatedAt: DomainTimestamp;
}

export interface Store extends SoftDeletable {
  id: string;
  ownerUid: string;
  name: string;
  normalizedName: string;
  notes?: string | null;
  archived: boolean;
  createdAt: DomainTimestamp;
  updatedAt: DomainTimestamp;
}
