import { createContext, useContext } from 'react';

import type {
  CatalogUsageRepository,
  GlobalCatalogReader,
  PersonalCatalogRepository,
} from '../application';

export interface CatalogFeatureContextValue {
  readonly actorUid: string;
  readonly globalRepository: GlobalCatalogReader;
  readonly personalRepository: PersonalCatalogRepository;
  readonly usageRepository: CatalogUsageRepository;
}

export const CatalogFeatureContext = createContext<CatalogFeatureContextValue | null>(null);

export function useCatalogFeature(): CatalogFeatureContextValue {
  const context = useContext(CatalogFeatureContext);
  if (context === null) {
    throw new Error('CatalogFeatureProvider deve envolver as rotas de catálogo.');
  }
  return context;
}
