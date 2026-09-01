import { createContext, useContext } from 'react';

import type { SearchService } from '../application';

export interface SearchFeatureContextValue {
  readonly actorUid: string;
  readonly service: SearchService;
}

export const SearchFeatureContext = createContext<SearchFeatureContextValue | null>(null);

export function useSearchFeature(): SearchFeatureContextValue {
  const context = useContext(SearchFeatureContext);
  if (context === null) throw new Error('SearchFeatureProvider deve envolver a rota de busca.');
  return context;
}
