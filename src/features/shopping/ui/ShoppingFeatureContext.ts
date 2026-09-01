import { createContext, useContext } from 'react';

import type { ShoppingRepository } from '../application';

export interface ShoppingFeatureContextValue {
  readonly actorUid: string;
  readonly actorDisplayName: string | null;
  readonly repository: ShoppingRepository;
}

export const ShoppingFeatureContext = createContext<ShoppingFeatureContextValue | null>(null);

export function useShoppingFeature(): ShoppingFeatureContextValue {
  const value = useContext(ShoppingFeatureContext);
  if (value === null) {
    throw new Error('ShoppingFeatureProvider não foi configurado.');
  }
  return value;
}
