import { useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

import type { UserPreferences, UserProfile } from '@/shared/types';

import type {
  AccountDeletionAuthenticationInput,
  AuthUser,
  EmailLoginInput,
  EmailRegistrationInput,
  PasswordChangeInput,
} from '../domain';
import type { AuthService } from '../services';
import {
  AuthContext,
  type AuthContextValue,
  type AuthStatus,
  type ProfileStatus,
} from './AuthContext';

export interface AuthProviderProps extends PropsWithChildren {
  service: AuthService;
}

interface AuthViewState {
  status: AuthStatus;
  user: AuthUser | null;
  error: unknown;
}

interface ProfileViewState {
  status: ProfileStatus;
  profile: UserProfile | null;
  error: unknown;
}

export function AuthProvider({ children, service }: AuthProviderProps) {
  const [authState, setAuthState] = useState<AuthViewState>({
    status: 'loading',
    user: null,
    error: null,
  });
  const [profileState, setProfileState] = useState<ProfileViewState>({
    status: 'idle',
    profile: null,
    error: null,
  });

  useEffect(
    () =>
      service.observeAuthState({
        next: (user) => {
          setAuthState({
            status: user === null ? 'unauthenticated' : 'authenticated',
            user,
            error: null,
          });
          setProfileState({
            status: user === null ? 'idle' : 'loading',
            profile: null,
            error: null,
          });
        },
        error: (error) => {
          setAuthState({ status: 'error', user: null, error });
          setProfileState({ status: 'idle', profile: null, error: null });
        },
      }),
    [service],
  );

  useEffect(() => {
    if (authState.status !== 'authenticated' || authState.user === null) {
      return undefined;
    }

    return service.observeProfile(authState.user.uid, {
      next: (profile) => {
        setProfileState({ status: 'ready', profile, error: null });
      },
      error: (error) => {
        setProfileState({ status: 'error', profile: null, error });
      },
    });
  }, [authState.status, authState.user, service]);

  const registerWithEmail = useCallback(
    (input: EmailRegistrationInput) => service.registerWithEmail(input),
    [service],
  );
  const loginWithEmail = useCallback(
    (input: EmailLoginInput) => service.loginWithEmail(input),
    [service],
  );
  const loginWithGoogle = useCallback(() => service.loginWithGoogle(), [service]);
  const sendPasswordReset = useCallback(
    (email: string) => service.sendPasswordReset(email),
    [service],
  );
  const logout = useCallback(() => service.logout(), [service]);
  const sendVerificationEmail = useCallback(() => service.sendVerificationEmail(), [service]);
  const updatePassword = useCallback(
    (input: PasswordChangeInput) => service.updatePassword(input),
    [service],
  );
  const updateDisplayName = useCallback(
    async (displayName: string) => {
      const user = await service.updateDisplayName(displayName);
      setAuthState({ status: 'authenticated', user, error: null });
      return user;
    },
    [service],
  );
  const updatePreferences = useCallback(
    (preferences: Partial<UserPreferences>) => service.updatePreferences(preferences),
    [service],
  );
  const reauthenticateForAccountDeletion = useCallback(
    (input: AccountDeletionAuthenticationInput) => service.reauthenticateForAccountDeletion(input),
    [service],
  );
  const deleteCurrentUser = useCallback(
    (expectedUid: string) => service.deleteCurrentUser(expectedUid),
    [service],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status: authState.status,
      user: authState.user,
      error: authState.error,
      profileStatus: profileState.status,
      profile: profileState.profile,
      profileError: profileState.error,
      phoneAuthEnabled: service.phoneAuthEnabled,
      registerWithEmail,
      loginWithEmail,
      loginWithGoogle,
      sendPasswordReset,
      logout,
      sendVerificationEmail,
      updatePassword,
      updateDisplayName,
      updatePreferences,
      reauthenticateForAccountDeletion,
      deleteCurrentUser,
    }),
    [
      authState,
      loginWithEmail,
      loginWithGoogle,
      logout,
      profileState,
      registerWithEmail,
      sendPasswordReset,
      sendVerificationEmail,
      service.phoneAuthEnabled,
      updateDisplayName,
      updatePassword,
      updatePreferences,
      reauthenticateForAccountDeletion,
      deleteCurrentUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
