import type { UserPreferences, UserProfile } from '@/shared/types';
import { normalizeEmail } from '@/shared/utils';
import type {
  CreateUserProfileInput,
  UserProfileObserver,
  UserProfileRepository,
} from '@/features/profile/data';

import {
  AuthFeatureError,
  type AccountDeletionAuthenticationInput,
  type AuthStateObserver,
  type AuthUser,
  type EmailLoginInput,
  type EmailRegistrationInput,
  type PasswordChangeInput,
  type PhoneOtpConfirmation,
  type PhoneOtpRequest,
  type RegistrationResult,
  userCanChangePassword,
} from '../domain';
import type { AuthGateway } from './AuthGateway';

export interface AuthServiceOptions {
  phoneAuthEnabled: boolean;
}

function displayNameFor(user: AuthUser): string {
  const currentName = user.displayName?.trim();
  if (currentName) {
    return currentName;
  }

  const localPart = user.email?.split('@')[0]?.trim();
  return localPart || 'Usuário';
}

function profileInputFor(user: AuthUser): CreateUserProfileInput {
  return {
    uid: user.uid,
    displayName: displayNameFor(user),
    email: user.email,
    emailNormalized: user.email === null ? null : normalizeEmail(user.email),
    phoneNumber: user.phoneNumber,
    photoURL: user.photoURL,
  };
}

function requireNonEmpty(value: string, error: AuthFeatureError): string {
  const normalizedValue = value.trim();
  if (normalizedValue.length === 0) {
    throw error;
  }
  return normalizedValue;
}

function errorHasCode(error: unknown, expectedCode: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === expectedCode || error.code === `firebase:${expectedCode}`)
  );
}

function isTransientProfileProvisioningError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }

  const code = typeof error.code === 'string' ? error.code.replace(/^firebase:/, '') : '';
  return (
    code === 'unavailable' ||
    code === 'firestore/unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'firestore/deadline-exceeded' ||
    code === 'auth/network-request-failed'
  );
}

/**
 * Application service that coordinates Firebase Authentication and private
 * profile provisioning without exposing either implementation to the UI.
 */
export class AuthService {
  readonly phoneAuthEnabled: boolean;

  constructor(
    private readonly gateway: AuthGateway,
    private readonly profileRepository: UserProfileRepository,
    options: AuthServiceOptions,
  ) {
    this.phoneAuthEnabled = options.phoneAuthEnabled;
  }

  observeAuthState(observer: AuthStateObserver): () => void {
    let active = true;
    let eventSequence = 0;

    const unsubscribe = this.gateway.subscribe({
      next: (user) => {
        const currentEvent = ++eventSequence;
        if (!active) {
          return;
        }

        // Restored Firebase sessions must remain usable with cached Firestore
        // data while offline. Profile reconciliation is therefore best-effort
        // here; explicit register/login operations still await it.
        observer.next(user);
        if (user !== null) {
          void Promise.resolve()
            .then(() => this.ensureProfile(user))
            .catch((error: unknown) => {
              if (
                active &&
                currentEvent === eventSequence &&
                !isTransientProfileProvisioningError(error)
              ) {
                observer.error(error);
              }
            });
        }
      },
      error: (error) => {
        if (active) {
          observer.error(error);
        }
      },
    });

    return () => {
      active = false;
      eventSequence += 1;
      unsubscribe();
    };
  }

  getCurrentUser(): AuthUser | null {
    return this.gateway.getCurrentUser();
  }

  async registerWithEmail(input: EmailRegistrationInput): Promise<RegistrationResult> {
    const displayName = requireNonEmpty(
      input.displayName,
      new AuthFeatureError('authentication_required', 'Informe seu nome.'),
    );
    const email = normalizeEmail(input.email);

    await this.gateway.registerWithEmail(email, input.password);
    const user = await this.gateway.updateDisplayName(displayName);
    await this.ensureProfile(user);

    let verificationEmailSent = true;
    try {
      await this.gateway.sendVerificationEmail();
    } catch {
      // Account creation succeeded. The profile page provides an explicit retry.
      verificationEmailSent = false;
    }

    return { user, verificationEmailSent };
  }

  async loginWithEmail(input: EmailLoginInput): Promise<AuthUser> {
    const user = await this.gateway.loginWithEmail(normalizeEmail(input.email), input.password);
    await this.ensureProfile(user);
    return user;
  }

  async loginWithGoogle(): Promise<AuthUser> {
    const user = await this.gateway.loginWithGoogle();
    await this.ensureProfile(user);
    return user;
  }

  async sendPasswordReset(email: string): Promise<void> {
    try {
      await this.gateway.sendPasswordReset(normalizeEmail(email));
    } catch (error: unknown) {
      // Keep the response indistinguishable to avoid account enumeration.
      if (!errorHasCode(error, 'auth/user-not-found')) {
        throw error;
      }
    }
  }

  logout(): Promise<void> {
    return this.gateway.logout();
  }

  async sendVerificationEmail(): Promise<void> {
    const user = this.requireCurrentUser();
    if (user.emailVerified) {
      return;
    }
    await this.gateway.sendVerificationEmail();
  }

  async updatePassword(input: PasswordChangeInput): Promise<void> {
    const user = this.requireCurrentUser();
    if (user.email === null) {
      throw new AuthFeatureError('email_required', 'A conta não possui e-mail.', {
        cause: user,
      });
    }
    if (!userCanChangePassword(user)) {
      throw new AuthFeatureError(
        'password_provider_required',
        'A conta não usa o provedor de senha.',
      );
    }

    await this.gateway.updatePasswordWithReauthentication(input.currentPassword, input.newPassword);
  }

  async reauthenticateForAccountDeletion(
    input: AccountDeletionAuthenticationInput,
  ): Promise<string> {
    const user = this.requireCurrentUser();
    if (userCanChangePassword(user)) {
      const currentPassword = input.currentPassword ?? '';
      if (currentPassword.trim().length === 0) {
        throw new AuthFeatureError(
          'current_password_required',
          'Informe sua senha atual para confirmar a exclusão.',
        );
      }
      await this.gateway.reauthenticateForAccountDeletion(currentPassword);
    } else if (user.providerIds.includes('google.com')) {
      await this.gateway.reauthenticateForAccountDeletion(null);
    } else {
      throw new AuthFeatureError(
        'account_deletion_reauthentication_unsupported',
        'A conta não possui um provedor compatível com a confirmação de exclusão.',
      );
    }

    this.assertCurrentIdentity(user.uid);
    return user.uid;
  }

  async deleteCurrentUser(expectedUid: string): Promise<void> {
    this.assertCurrentIdentity(expectedUid);
    await this.gateway.deleteCurrentUser();
  }

  async updateDisplayName(displayName: string): Promise<AuthUser> {
    const currentUser = this.requireCurrentUser();
    const normalizedName = requireNonEmpty(
      displayName,
      new AuthFeatureError('authentication_required', 'Informe seu nome.'),
    );
    const updatedUser = await this.gateway.updateDisplayName(normalizedName);
    await this.profileRepository.updateProfile(currentUser.uid, {
      displayName: normalizedName,
    });
    return updatedUser;
  }

  async updatePreferences(preferences: Partial<UserPreferences>): Promise<void> {
    const user = this.requireCurrentUser();
    await this.profileRepository.updatePreferences(user.uid, preferences);
  }

  getProfile(uid: string): Promise<UserProfile | null> {
    return this.profileRepository.get(uid);
  }

  observeProfile(uid: string, observer: UserProfileObserver): () => void {
    return this.profileRepository.subscribe(uid, observer);
  }

  async requestPhoneOtp(request: PhoneOtpRequest): Promise<PhoneOtpConfirmation> {
    if (!this.phoneAuthEnabled) {
      throw new AuthFeatureError(
        'phone_authentication_disabled',
        'A autenticação por telefone está desabilitada.',
      );
    }

    const phoneNumber = request.phoneNumber.trim();
    if (!/^\+[1-9]\d{7,14}$/.test(phoneNumber)) {
      throw new AuthFeatureError('invalid_phone_number', 'O telefone não está no formato E.164.');
    }

    const confirmation = await this.gateway.requestPhoneOtp(
      phoneNumber,
      request.applicationVerifier,
    );

    return {
      confirm: async (verificationCode) => {
        const user = await confirmation.confirm(verificationCode.trim());
        await this.ensureProfile(user);
        return user;
      },
    };
  }

  private requireCurrentUser(): AuthUser {
    const user = this.gateway.getCurrentUser();
    if (user === null) {
      throw new AuthFeatureError('authentication_required', 'Nenhum usuário autenticado.');
    }
    return user;
  }

  private assertCurrentIdentity(expectedUid: string): void {
    if (this.gateway.getCurrentUser()?.uid !== expectedUid) {
      throw new AuthFeatureError(
        'account_identity_changed',
        'A identidade autenticada mudou durante a exclusão da conta.',
      );
    }
  }

  private ensureProfile(user: AuthUser): Promise<void> {
    return this.profileRepository.ensureProfile(profileInputFor(user));
  }
}
