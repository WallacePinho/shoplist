import { createContext, useContext } from 'react';

import type { ListRepository } from '../application';

export interface ListFeatureContextValue {
  readonly repository: ListRepository;
  readonly actorUid: string;
  readonly actorDisplayName: string | null;
}

export const ListFeatureContext = createContext<ListFeatureContextValue | null>(null);

export function useListFeature(): ListFeatureContextValue {
  const context = useContext(ListFeatureContext);
  if (context === null) {
    throw new Error('ListFeatureProvider deve envolver as rotas de listas.');
  }
  return context;
}
