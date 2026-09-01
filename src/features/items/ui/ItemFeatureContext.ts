import { createContext, useContext } from 'react';

import type {
  CatalogUsageRepository,
  GlobalCatalogReader,
  PersonalCatalogRepository,
} from '@/features/catalog/application';
import type { ListRepository } from '@/features/lists/application';
import type { PlatformService } from '@/shared/platform';
import type { ItemReferenceRepository, ListItemRepository } from '../application';

export interface ItemFeatureContextValue {
  readonly actorUid: string;
  readonly repository: ListItemRepository;
  readonly listRepository: ListRepository;
  readonly referenceRepository: ItemReferenceRepository;
  readonly globalCatalogRepository: GlobalCatalogReader;
  readonly personalCatalogRepository: PersonalCatalogRepository;
  readonly usageRepository?: CatalogUsageRepository;
  readonly platformService: PlatformService;
}

export const ItemFeatureContext = createContext<ItemFeatureContextValue | null>(null);

export function useItemFeature(): ItemFeatureContextValue {
  const context = useContext(ItemFeatureContext);
  if (context === null) {
    throw new Error('ItemFeatureProvider deve envolver os itens da lista.');
  }
  return context;
}
