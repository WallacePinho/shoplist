import type { ReactNode } from 'react';

import type { ShoppingRepository } from '../application';
import { ShoppingFeatureContext } from './ShoppingFeatureContext';
import { ShoppingToastViewport } from './ShoppingToastViewport';

export interface ShoppingFeatureProviderProps {
  readonly actorUid: string;
  readonly actorDisplayName?: string | null;
  readonly repository: ShoppingRepository;
  readonly children: ReactNode;
}

export function ShoppingFeatureProvider({
  actorDisplayName = null,
  actorUid,
  children,
  repository,
}: ShoppingFeatureProviderProps) {
  return (
    <ShoppingFeatureContext.Provider value={{ actorUid, actorDisplayName, repository }}>
      {children}
      <ShoppingToastViewport />
    </ShoppingFeatureContext.Provider>
  );
}
