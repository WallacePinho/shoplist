import { createContext, useContext } from 'react';

import type { UserPreferences, UserProfile } from '@/shared/types';

import type {
  AccountDeletionAuthenticationInput,
  AuthUser,
  EmailLoginInput,
  EmailRegistrationInput,
  PasswordChangeInput,
  RegistrationResult,
} from '../domain';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'error';
export type ProfileStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  error: unknown;
  profileStatus: ProfileStatus;
  profile: UserProfile | null;
  profileError: unknown;
  phoneAuthEnabled: boolean;
  registerWithEmail(input: EmailRegistrationInput): Promise<RegistrationResult>;
  loginWithEmail(input: EmailLoginInput): Promise<AuthUser>;
  loginWithGoogle(): Promise<AuthUser>;
  sendPasswordReset(email: string): Promise<void>;
  logout(): Promise<void>;
  sendVerificationEmail(): Promise<void>;
  updatePassword(input: PasswordChangeInput): Promise<void>;
  updateDisplayName(displayName: string): Promise<AuthUser>;
  updatePreferences(preferences: Partial<UserPreferences>): Promise<void>;
  reauthenticateForAccountDeletion(input: AccountDeletionAuthenticationInput): Promise<string>;
  deleteCurrentUser(expectedUid: string): Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error('useAuth deve ser utilizado dentro de AuthProvider.');
  }
  return context;
}
