import { createContext, useContext } from 'react';

import type { HistoryRepository } from '../application';

export interface HistoryFeatureContextValue {
  readonly actorUid: string;
  readonly repository: HistoryRepository;
}

export const HistoryFeatureContext = createContext<HistoryFeatureContextValue | null>(null);

export function useHistoryFeature(): HistoryFeatureContextValue {
  const context = useContext(HistoryFeatureContext);
  if (context === null) {
    throw new Error('HistoryFeatureProvider deve envolver as telas de histórico.');
  }
  return context;
}
