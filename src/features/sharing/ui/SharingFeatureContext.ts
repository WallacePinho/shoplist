import { createContext, useContext } from 'react';

import type { SharingRepository } from '../application';
import type { SharingActor } from '../domain';

export interface SharingFeatureContextValue {
  readonly actor: SharingActor;
  readonly repository: SharingRepository;
}

export const SharingFeatureContext = createContext<SharingFeatureContextValue | null>(null);

export function useSharingFeature(): SharingFeatureContextValue {
  const context = useContext(SharingFeatureContext);
  if (context === null) {
    throw new Error('SharingFeatureProvider deve envolver as telas de compartilhamento.');
  }
  return context;
}
