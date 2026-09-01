import type { CatalogItem, Category, DomainTimestamp, PersonalTag, Unit } from '@/shared/types';

export const CATALOG_TABS = ['all', 'favorites', 'personal'] as const;
export type CatalogTab = (typeof CATALOG_TABS)[number];

export const CATALOG_ARCHIVE_FILTERS = ['active', 'archived'] as const;
export type CatalogArchiveFilter = (typeof CATALOG_ARCHIVE_FILTERS)[number];

export interface CatalogFilters {
  readonly tab: CatalogTab;
  readonly archive: CatalogArchiveFilter;
  readonly query: string;
  readonly categoryId: string | null;
}

export interface CatalogReferenceData {
  readonly globalCategories: readonly Category[];
  readonly personalCategories: readonly Category[];
  readonly personalUnits: readonly Unit[];
  readonly personalTags: readonly PersonalTag[];
}

export interface PersonalCatalogReferenceData {
  readonly personalCategories: readonly Category[];
  readonly personalUnits: readonly Unit[];
  readonly personalTags: readonly PersonalTag[];
}

export interface CatalogUsageSignal {
  /** Source and id are preferred; normalized-name matching is a safe fallback for old snapshots. */
  readonly catalogSource?: CatalogItem['source'] | null;
  readonly catalogItemId?: string | null;
  readonly itemNameSnapshot: string;
  readonly occurrenceCount: number;
  readonly lastUsedAt?: DomainTimestamp | null;
}

export interface FrequentCatalogItem {
  readonly item: CatalogItem;
  readonly occurrenceCount: number;
  readonly lastUsedAt?: DomainTimestamp | null;
}

export const STANDARD_CATALOG_UNITS = Object.freeze([
  { name: 'unidade', abbreviation: 'un' },
  { name: 'pacote', abbreviation: 'pct' },
  { name: 'caixa', abbreviation: 'cx' },
  { name: 'quilograma', abbreviation: 'kg' },
  { name: 'grama', abbreviation: 'g' },
  { name: 'litro', abbreviation: 'L' },
  { name: 'mililitro', abbreviation: 'ml' },
  { name: 'garrafa', abbreviation: 'gfa' },
  { name: 'lata', abbreviation: 'lata' },
  { name: 'pote', abbreviation: 'pote' },
  { name: 'saco', abbreviation: 'saco' },
  { name: 'bandeja', abbreviation: 'bdj' },
  { name: 'dúzia', abbreviation: 'dz' },
] as const);

export const EMPTY_CATALOG_REFERENCE_DATA: CatalogReferenceData = Object.freeze({
  globalCategories: Object.freeze([]),
  personalCategories: Object.freeze([]),
  personalUnits: Object.freeze([]),
  personalTags: Object.freeze([]),
});

export const EMPTY_PERSONAL_CATALOG_REFERENCE_DATA: PersonalCatalogReferenceData = Object.freeze({
  personalCategories: Object.freeze([]),
  personalUnits: Object.freeze([]),
  personalTags: Object.freeze([]),
});
