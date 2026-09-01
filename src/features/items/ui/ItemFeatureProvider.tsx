import type { ReactNode } from 'react';

import type {
  CatalogUsageRepository,
  GlobalCatalogReader,
  PersonalCatalogRepository,
} from '@/features/catalog/application';
import type { ListRepository } from '@/features/lists/application';
import { platformService as defaultPlatformService, type PlatformService } from '@/shared/platform';

import type { ItemReferenceRepository, ListItemRepository } from '../application';
import { ItemFeatureContext } from './ItemFeatureContext';
import { ItemToastViewport } from './ItemToastViewport';

export interface ItemFeatureProviderProps {
  readonly actorUid: string;
  readonly repository: ListItemRepository;
  readonly listRepository: ListRepository;
  readonly referenceRepository: ItemReferenceRepository;
  readonly globalCatalogRepository: GlobalCatalogReader;
  readonly personalCatalogRepository: PersonalCatalogRepository;
  readonly usageRepository?: CatalogUsageRepository;
  readonly platformService?: PlatformService;
  readonly children: ReactNode;
}

export function ItemFeatureProvider({
  actorUid,
  children,
  globalCatalogRepository,
  listRepository,
  personalCatalogRepository,
  referenceRepository,
  repository,
  platformService = defaultPlatformService,
  usageRepository,
}: ItemFeatureProviderProps) {
  return (
    <ItemFeatureContext.Provider
      value={{
        actorUid,
        repository,
        listRepository,
        referenceRepository,
        globalCatalogRepository,
        personalCatalogRepository,
        usageRepository,
        platformService,
      }}
    >
      {children}
      <ItemToastViewport />
    </ItemFeatureContext.Provider>
  );
}
