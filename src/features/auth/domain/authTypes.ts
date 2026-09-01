import type { ApplicationVerifier } from 'firebase/auth';

export interface AuthUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  emailVerified: boolean;
  phoneNumber: string | null;
  photoURL: string | null;
  providerIds: readonly string[];
}

export interface EmailRegistrationInput {
  displayName: string;
  email: string;
  password: string;
}

export interface EmailLoginInput {
  email: string;
  password: string;
}

export interface PasswordChangeInput {
  currentPassword: string;
  newPassword: string;
}

export interface AccountDeletionAuthenticationInput {
  /** Required for accounts that use the password provider. */
  currentPassword?: string;
}

export interface RegistrationResult {
  user: AuthUser;
  verificationEmailSent: boolean;
}

export interface AuthStateObserver {
  next(user: AuthUser | null): void;
  error(error: unknown): void;
}

export interface PhoneOtpConfirmation {
  confirm(verificationCode: string): Promise<AuthUser>;
}

/** Uses Firebase's official ApplicationVerifier (normally RecaptchaVerifier). */
export interface PhoneOtpRequest {
  phoneNumber: string;
  applicationVerifier: ApplicationVerifier;
}

export const PASSWORD_PROVIDER_ID = 'password';

export function userCanChangePassword(user: AuthUser): boolean {
  return user.email !== null && user.providerIds.includes(PASSWORD_PROVIDER_ID);
}
