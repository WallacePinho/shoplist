import type { ReactNode } from 'react';

import type { SharingRepository } from '../application';
import type { SharingActor } from '../domain';
import { SharingFeatureContext } from './SharingFeatureContext';
import { SharingToastViewport } from './SharingToastViewport';

export interface SharingFeatureProviderProps {
  readonly actor: SharingActor;
  readonly repository: SharingRepository;
  readonly children: ReactNode;
}

export function SharingFeatureProvider({
  actor,
  children,
  repository,
}: SharingFeatureProviderProps) {
  return (
    <SharingFeatureContext.Provider value={{ actor, repository }}>
      {children}
      <SharingToastViewport />
    </SharingFeatureContext.Provider>
  );
}
