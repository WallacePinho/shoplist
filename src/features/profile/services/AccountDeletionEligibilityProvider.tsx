import type { PropsWithChildren } from 'react';

import type { AccountDeletionPort } from './AccountDeletionEligibility';
import { AccountDeletionEligibilityContext } from './AccountDeletionEligibilityContext';

export interface AccountDeletionEligibilityProviderProps extends PropsWithChildren {
  readonly port: AccountDeletionPort;
}

export function AccountDeletionEligibilityProvider({
  children,
  port,
}: AccountDeletionEligibilityProviderProps) {
  return (
    <AccountDeletionEligibilityContext.Provider value={port}>
      {children}
    </AccountDeletionEligibilityContext.Provider>
  );
}
