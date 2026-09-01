import type { ApplicationVerifier } from 'firebase/auth';

import type { AuthStateObserver, AuthUser, PhoneOtpConfirmation } from '../domain';

/** SDK boundary kept injectable so unit tests never need a live Firebase app. */
export interface AuthGateway {
  subscribe(observer: AuthStateObserver): () => void;
  getCurrentUser(): AuthUser | null;
  registerWithEmail(email: string, password: string): Promise<AuthUser>;
  loginWithEmail(email: string, password: string): Promise<AuthUser>;
  loginWithGoogle(): Promise<AuthUser>;
  sendPasswordReset(email: string): Promise<void>;
  logout(): Promise<void>;
  sendVerificationEmail(): Promise<void>;
  updateDisplayName(displayName: string): Promise<AuthUser>;
  updatePasswordWithReauthentication(currentPassword: string, newPassword: string): Promise<void>;
  reauthenticateForAccountDeletion(currentPassword: string | null): Promise<void>;
  deleteCurrentUser(): Promise<void>;
  requestPhoneOtp(
    phoneNumber: string,
    applicationVerifier: ApplicationVerifier,
  ): Promise<PhoneOtpConfirmation>;
}
