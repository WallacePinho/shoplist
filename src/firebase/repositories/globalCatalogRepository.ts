import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  where,
  type Firestore,
  type QueryConstraint,
  type Unsubscribe,
} from 'firebase/firestore';

import { normalizeSearchText } from '@/shared/utils';
import type { CatalogItem, Category, CategoryKind, ListTemplate } from '@/shared/types';

import { catalogItemConverter, categoryConverter, listTemplateConverter } from '../converters';
import { firestorePaths } from './paths';
import {
  subscribeToQuery,
  type RepositoryCollectionSnapshot,
  type RepositoryObserver,
} from './subscriptions';

const DEFAULT_RESULT_LIMIT = 30;
const MAX_RESULT_LIMIT = 100;

function safeLimit(value: number | undefined): number {
  if (value === undefined) return DEFAULT_RESULT_LIMIT;
  if (!Number.isSafeInteger(value) || value < 1 || value > MAX_RESULT_LIMIT) {
    throw new RangeError(`O limite deve ser um inteiro entre 1 e ${MAX_RESULT_LIMIT}.`);
  }
  return value;
}

export interface GlobalCatalogSearchOptions {
  readonly limit?: number;
}

export interface GlobalCatalogRepository {
  getItem(itemId: string): Promise<CatalogItem | null>;
  listItems(options?: GlobalCatalogSearchOptions): Promise<readonly CatalogItem[]>;
  searchItems(term: string, options?: GlobalCatalogSearchOptions): Promise<readonly CatalogItem[]>;
  subscribeToSearch(
    term: string,
    observer: RepositoryObserver<RepositoryCollectionSnapshot<CatalogItem>>,
    options?: GlobalCatalogSearchOptions,
  ): Unsubscribe;
  listCategories(kind?: CategoryKind): Promise<readonly Category[]>;
  listTemplates(): Promise<readonly ListTemplate[]>;
}

export class FirestoreGlobalCatalogRepository implements GlobalCatalogRepository {
  constructor(private readonly firestore: Firestore) {}

  async getItem(itemId: string): Promise<CatalogItem | null> {
    const reference = doc(this.firestore, firestorePaths.globalCatalog, itemId).withConverter(
      catalogItemConverter,
    );
    const snapshot = await getDoc(reference);
    return snapshot.exists() ? snapshot.data() : null;
  }

  async listItems(options?: GlobalCatalogSearchOptions): Promise<readonly CatalogItem[]> {
    const snapshot = await getDocs(this.itemsQuery('', options));
    return snapshot.docs.map((document) => document.data());
  }

  async searchItems(
    term: string,
    options?: GlobalCatalogSearchOptions,
  ): Promise<readonly CatalogItem[]> {
    const snapshot = await getDocs(this.itemsQuery(term, options));
    return snapshot.docs.map((document) => document.data());
  }

  subscribeToSearch(
    term: string,
    observer: RepositoryObserver<RepositoryCollectionSnapshot<CatalogItem>>,
    options?: GlobalCatalogSearchOptions,
  ): Unsubscribe {
    return subscribeToQuery(this.itemsQuery(term, options), observer);
  }

  async listCategories(kind?: CategoryKind): Promise<readonly Category[]> {
    const constraints: QueryConstraint[] = [where('archived', '==', false)];
    if (kind !== undefined) constraints.push(where('kind', '==', kind));
    constraints.push(orderBy('sortOrder', 'asc'), orderBy('normalizedName', 'asc'));

    const sourceQuery = query(
      collection(this.firestore, firestorePaths.globalCategories).withConverter(categoryConverter),
      ...constraints,
    );
    const snapshot = await getDocs(sourceQuery);
    return snapshot.docs.map((document) => document.data());
  }

  async listTemplates(): Promise<readonly ListTemplate[]> {
    const sourceQuery = query(
      collection(this.firestore, firestorePaths.globalTemplates).withConverter(
        listTemplateConverter,
      ),
      orderBy('name', 'asc'),
    );
    const snapshot = await getDocs(sourceQuery);
    return snapshot.docs.map((document) => document.data());
  }

  private itemsQuery(term: string, options?: GlobalCatalogSearchOptions) {
    const normalizedTerm = normalizeSearchText(term);
    const constraints: QueryConstraint[] = [where('archived', '==', false)];
    if (normalizedTerm.length > 0) {
      constraints.push(where('searchPrefixes', 'array-contains', normalizedTerm.slice(0, 32)));
    }
    constraints.push(orderBy('normalizedName', 'asc'), limit(safeLimit(options?.limit)));

    return query(
      collection(this.firestore, firestorePaths.globalCatalog).withConverter(catalogItemConverter),
      ...constraints,
    );
  }
}
