import type { ReactNode } from 'react';

import type { HistoryRepository } from '../application';
import { HistoryFeatureContext } from './HistoryFeatureContext';

export interface HistoryFeatureProviderProps {
  readonly actorUid: string;
  readonly repository: HistoryRepository;
  readonly children: ReactNode;
}

export function HistoryFeatureProvider({
  actorUid,
  children,
  repository,
}: HistoryFeatureProviderProps) {
  return (
    <HistoryFeatureContext.Provider value={{ actorUid, repository }}>
      {children}
    </HistoryFeatureContext.Provider>
  );
}
