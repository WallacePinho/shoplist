import { createContext, useContext } from 'react';

import type { AccountDeletionPort } from './AccountDeletionEligibility';

export const AccountDeletionEligibilityContext = createContext<AccountDeletionPort | undefined>(
  undefined,
);

export function useAccountDeletionEligibility(): AccountDeletionPort | undefined {
  return useContext(AccountDeletionEligibilityContext);
}
