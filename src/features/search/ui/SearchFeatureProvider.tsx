import type { ReactNode } from 'react';

import type { SearchService } from '../application';
import { SearchFeatureContext } from './SearchFeatureContext';

export interface SearchFeatureProviderProps {
  readonly actorUid: string;
  readonly service: SearchService;
  readonly children: ReactNode;
}

export function SearchFeatureProvider({ actorUid, children, service }: SearchFeatureProviderProps) {
  return (
    <SearchFeatureContext.Provider value={{ actorUid, service }}>
      {children}
    </SearchFeatureContext.Provider>
  );
}
