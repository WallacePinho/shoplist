import type { ReactNode } from 'react';

import type { ListRepository } from '../application';
import { ListFeatureContext } from './ListFeatureContext';
import { ListToastViewport } from './listNotifications';

export interface ListFeatureProviderProps {
  readonly actorUid: string;
  readonly actorDisplayName?: string | null;
  readonly repository: ListRepository;
  readonly children: ReactNode;
}

export function ListFeatureProvider({
  actorDisplayName = null,
  actorUid,
  children,
  repository,
}: ListFeatureProviderProps) {
  return (
    <ListFeatureContext.Provider value={{ actorDisplayName, actorUid, repository }}>
      {children}
      <ListToastViewport />
    </ListFeatureContext.Provider>
  );
}
