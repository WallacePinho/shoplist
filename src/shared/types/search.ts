import type { CatalogSource, DomainTimestamp } from './common';

export interface SearchIndexFields {
  normalizedText: string;
  tokens: readonly string[];
  prefixes: readonly string[];
}

export type GlobalSearchResult =
  | {
      type: 'list';
      id: string;
      name: string;
      normalizedName: string;
      updatedAt: DomainTimestamp;
    }
  | {
      type: 'catalog_item';
      id: string;
      source: CatalogSource;
      name: string;
      normalizedName: string;
    }
  | {
      type: 'price_history';
      id: string;
      listId: string;
      listNameSnapshot: string;
      itemNameSnapshot: string;
      totalPriceCents: number;
      purchasedAt: DomainTimestamp;
    };
