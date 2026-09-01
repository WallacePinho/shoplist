import type { ApplicationVerifier, Auth, User } from 'firebase/auth';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  deleteUser,
  getIdToken,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
} from 'firebase/auth';

import { AuthFeatureError, type AuthUser, type PhoneOtpConfirmation } from '../domain';
import type { AuthGateway } from '../services';

function toAuthUser(user: User): AuthUser {
  return {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    emailVerified: user.emailVerified,
    phoneNumber: user.phoneNumber,
    photoURL: user.photoURL,
    providerIds: [...new Set(user.providerData.map((provider) => provider.providerId))],
  };
}

/** Concrete adapter around Firebase Authentication's modular web SDK. */
export class FirebaseAuthGateway implements AuthGateway {
  constructor(private readonly auth: Auth) {}

  subscribe(observer: Parameters<AuthGateway['subscribe']>[0]): () => void {
    return onAuthStateChanged(
      this.auth,
      (user) => observer.next(user === null ? null : toAuthUser(user)),
      (error) => observer.error(error),
    );
  }

  getCurrentUser(): AuthUser | null {
    const user = this.auth.currentUser;
    return user === null ? null : toAuthUser(user);
  }

  async registerWithEmail(email: string, password: string): Promise<AuthUser> {
    const credential = await createUserWithEmailAndPassword(this.auth, email, password);
    return toAuthUser(credential.user);
  }

  async loginWithEmail(email: string, password: string): Promise<AuthUser> {
    const credential = await signInWithEmailAndPassword(this.auth, email, password);
    return toAuthUser(credential.user);
  }

  async loginWithGoogle(): Promise<AuthUser> {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const credential = await signInWithPopup(this.auth, provider);
    return toAuthUser(credential.user);
  }

  sendPasswordReset(email: string): Promise<void> {
    return sendPasswordResetEmail(this.auth, email);
  }

  logout(): Promise<void> {
    return signOut(this.auth);
  }

  sendVerificationEmail(): Promise<void> {
    return sendEmailVerification(this.requireCurrentUser());
  }

  async updateDisplayName(displayName: string): Promise<AuthUser> {
    const user = this.requireCurrentUser();
    await updateProfile(user, { displayName });
    return toAuthUser(user);
  }

  async updatePasswordWithReauthentication(
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = this.requireCurrentUser();
    if (user.email === null) {
      throw new AuthFeatureError('email_required', 'A conta não possui e-mail.');
    }

    const credential = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, newPassword);
  }

  async reauthenticateForAccountDeletion(currentPassword: string | null): Promise<void> {
    const user = this.requireCurrentUser();
    const providerIds = new Set(user.providerData.map((provider) => provider.providerId));
    if (providerIds.has(EmailAuthProvider.PROVIDER_ID)) {
      if (user.email === null) {
        throw new AuthFeatureError('email_required', 'A conta não possui e-mail.');
      }
      if (currentPassword === null) {
        throw new AuthFeatureError(
          'current_password_required',
          'Informe sua senha atual para confirmar a exclusão.',
        );
      }
      await reauthenticateWithCredential(
        user,
        EmailAuthProvider.credential(user.email, currentPassword),
      );
    } else if (providerIds.has(GoogleAuthProvider.PROVIDER_ID)) {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await reauthenticateWithPopup(user, provider);
    } else {
      throw new AuthFeatureError(
        'account_deletion_reauthentication_unsupported',
        'A conta não possui um provedor compatível com a confirmação de exclusão.',
      );
    }

    // Firestore Rules require a recent `auth_time` before the account-deletion
    // lock can be created or promoted. Force-refresh so the reauthentication
    // performed above is represented in the token used by the next write.
    await getIdToken(user, true);
  }

  deleteCurrentUser(): Promise<void> {
    return deleteUser(this.requireCurrentUser());
  }

  async requestPhoneOtp(
    phoneNumber: string,
    applicationVerifier: ApplicationVerifier,
  ): Promise<PhoneOtpConfirmation> {
    const confirmation = await signInWithPhoneNumber(this.auth, phoneNumber, applicationVerifier);

    return {
      confirm: async (verificationCode) => {
        const credential = await confirmation.confirm(verificationCode);
        return toAuthUser(credential.user);
      },
    };
  }

  private requireCurrentUser(): User {
    const user = this.auth.currentUser;
    if (user === null) {
      throw new AuthFeatureError('authentication_required', 'Nenhum usuário autenticado.');
    }
    return user;
  }
}
