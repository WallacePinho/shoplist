import type { ReactNode } from 'react';

import type {
  CatalogUsageRepository,
  GlobalCatalogReader,
  PersonalCatalogRepository,
} from '../application';
import { CatalogFeatureContext } from './CatalogFeatureContext';
import { CatalogToastViewport } from './CatalogToastViewport';

export interface CatalogFeatureProviderProps {
  readonly actorUid: string;
  readonly globalRepository: GlobalCatalogReader;
  readonly personalRepository: PersonalCatalogRepository;
  readonly usageRepository: CatalogUsageRepository;
  readonly children: ReactNode;
}

export function CatalogFeatureProvider({
  actorUid,
  children,
  globalRepository,
  personalRepository,
  usageRepository,
}: CatalogFeatureProviderProps) {
  return (
    <CatalogFeatureContext.Provider
      value={{ actorUid, globalRepository, personalRepository, usageRepository }}
    >
      {children}
      <CatalogToastViewport />
    </CatalogFeatureContext.Provider>
  );
}
