import type { ApplicationVerifier } from 'firebase/auth';

import type { CreateUserProfileInput, UserProfileRepository } from '@/features/profile/data';

import type { AuthStateObserver, AuthUser, PhoneOtpConfirmation } from '../domain';
import type { AuthGateway } from './AuthGateway';
import { AuthService } from './AuthService';

function authUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    uid: 'user-1',
    displayName: 'Wallace',
    email: 'wallace@example.com',
    emailVerified: false,
    phoneNumber: null,
    photoURL: null,
    providerIds: ['password'],
    ...overrides,
  };
}

function firebaseError(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

const applicationVerifier: ApplicationVerifier = {
  type: 'recaptcha',
  verify: () => Promise.resolve('test-token'),
};

interface RepositoryDouble {
  repository: UserProfileRepository;
  ensureProfile: ReturnType<typeof vi.fn<UserProfileRepository['ensureProfile']>>;
  updateProfile: ReturnType<typeof vi.fn<UserProfileRepository['updateProfile']>>;
  updatePreferences: ReturnType<typeof vi.fn<UserProfileRepository['updatePreferences']>>;
}

function profileRepositoryDouble(): RepositoryDouble {
  const ensureProfile = vi
    .fn<UserProfileRepository['ensureProfile']>()
    .mockResolvedValue(undefined);
  const updateProfile = vi
    .fn<UserProfileRepository['updateProfile']>()
    .mockResolvedValue(undefined);
  const updatePreferences = vi
    .fn<UserProfileRepository['updatePreferences']>()
    .mockResolvedValue(undefined);

  return {
    ensureProfile,
    updateProfile,
    updatePreferences,
    repository: {
      ensureProfile,
      get: vi.fn<UserProfileRepository['get']>().mockResolvedValue(null),
      subscribe: vi
        .fn<UserProfileRepository['subscribe']>()
        .mockImplementation(() => () => undefined),
      updateProfile,
      updatePreferences,
    },
  };
}

function gatewayDouble(overrides: Partial<AuthGateway> = {}): AuthGateway {
  const defaultUser = authUser();
  return {
    subscribe: vi.fn(() => () => undefined),
    getCurrentUser: vi.fn(() => defaultUser),
    registerWithEmail: vi.fn(() => Promise.resolve(defaultUser)),
    loginWithEmail: vi.fn(() => Promise.resolve(defaultUser)),
    loginWithGoogle: vi.fn(() => Promise.resolve(defaultUser)),
    sendPasswordReset: vi.fn(() => Promise.resolve()),
    logout: vi.fn(() => Promise.resolve()),
    sendVerificationEmail: vi.fn(() => Promise.resolve()),
    updateDisplayName: vi.fn((displayName: string) =>
      Promise.resolve({
        ...defaultUser,
        displayName,
      }),
    ),
    updatePasswordWithReauthentication: vi.fn(() => Promise.resolve()),
    reauthenticateForAccountDeletion: vi.fn(() => Promise.resolve()),
    deleteCurrentUser: vi.fn(() => Promise.resolve()),
    requestPhoneOtp: vi.fn(() =>
      Promise.resolve({
        confirm: () => Promise.resolve(defaultUser),
      }),
    ),
    ...overrides,
  };
}

describe('AuthService', () => {
  it('registers with a normalized email and finishes profile provisioning with the chosen name', async () => {
    const profile = profileRepositoryDouble();
    const createdUser = authUser({ displayName: null, email: 'person@example.com' });
    const namedUser = authUser({ displayName: 'Pessoa da Silva', email: 'person@example.com' });
    const registerWithEmail = vi.fn(() => Promise.resolve(createdUser));
    const updateDisplayName = vi.fn(() => Promise.resolve(namedUser));
    const sendVerificationEmail = vi.fn(() => Promise.resolve());
    const gateway = gatewayDouble({
      registerWithEmail,
      updateDisplayName,
      sendVerificationEmail,
    });
    const service = new AuthService(gateway, profile.repository, { phoneAuthEnabled: false });

    const result = await service.registerWithEmail({
      displayName: '  Pessoa da Silva  ',
      email: '  PERSON@Example.COM ',
      password: 'correct horse battery staple',
    });

    expect(registerWithEmail).toHaveBeenCalledWith(
      'person@example.com',
      'correct horse battery staple',
    );
    expect(updateDisplayName).toHaveBeenCalledWith('Pessoa da Silva');
    expect(profile.ensureProfile).toHaveBeenLastCalledWith({
      uid: 'user-1',
      displayName: 'Pessoa da Silva',
      email: 'person@example.com',
      emailNormalized: 'person@example.com',
      phoneNumber: null,
      photoURL: null,
    } satisfies CreateUserProfileInput);
    expect(profile.ensureProfile.mock.lastCall?.[0]).not.toHaveProperty('preferences');
    expect(sendVerificationEmail).toHaveBeenCalledOnce();
    expect(result).toEqual({ user: namedUser, verificationEmailSent: true });
  });

  it('keeps a successful registration usable when verification delivery fails', async () => {
    const profile = profileRepositoryDouble();
    const gateway = gatewayDouble({
      sendVerificationEmail: vi.fn(() =>
        Promise.reject(firebaseError('auth/network-request-failed')),
      ),
    });
    const service = new AuthService(gateway, profile.repository, { phoneAuthEnabled: false });

    const result = await service.registerWithEmail({
      displayName: 'Wallace',
      email: 'wallace@example.com',
      password: 'password123',
    });

    expect(result.verificationEmailSent).toBe(false);
    expect(profile.ensureProfile).toHaveBeenCalledOnce();
  });

  it('publishes a restored session immediately and reconciles its profile in the background', async () => {
    const profile = profileRepositoryDouble();
    let gatewayObserver: AuthStateObserver | undefined;
    const gateway = gatewayDouble({
      subscribe: (observer) => {
        gatewayObserver = observer;
        return () => undefined;
      },
    });
    const service = new AuthService(gateway, profile.repository, { phoneAuthEnabled: false });
    const next = vi.fn<(user: AuthUser | null) => void>();

    service.observeAuthState({ next, error: vi.fn() });
    gatewayObserver?.next(authUser({ displayName: null }));

    expect(next).toHaveBeenCalledOnce();
    await vi.waitFor(() => expect(profile.ensureProfile).toHaveBeenCalledOnce());
    expect(profile.ensureProfile).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'wallace' }),
    );
  });

  it('keeps an offline restored session authenticated when background profile reconciliation fails', async () => {
    const profile = profileRepositoryDouble();
    profile.ensureProfile.mockRejectedValue(firebaseError('unavailable'));
    let gatewayObserver: AuthStateObserver | undefined;
    const gateway = gatewayDouble({
      subscribe: (observer) => {
        gatewayObserver = observer;
        return () => undefined;
      },
    });
    const service = new AuthService(gateway, profile.repository, { phoneAuthEnabled: false });
    const next = vi.fn<(user: AuthUser | null) => void>();
    const error = vi.fn<(error: unknown) => void>();

    service.observeAuthState({ next, error });
    gatewayObserver?.next(authUser());
    await vi.waitFor(() => expect(profile.ensureProfile).toHaveBeenCalledOnce());

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ uid: 'user-1' }));
    expect(error).not.toHaveBeenCalled();
  });

  it('surfaces non-transient profile reconciliation failures instead of hiding security errors', async () => {
    const profile = profileRepositoryDouble();
    const permissionError = firebaseError('firestore/permission-denied');
    profile.ensureProfile.mockRejectedValue(permissionError);
    let gatewayObserver: AuthStateObserver | undefined;
    const gateway = gatewayDouble({
      subscribe: (observer) => {
        gatewayObserver = observer;
        return () => undefined;
      },
    });
    const service = new AuthService(gateway, profile.repository, { phoneAuthEnabled: false });
    const next = vi.fn<(user: AuthUser | null) => void>();
    const error = vi.fn<(error: unknown) => void>();

    service.observeAuthState({ next, error });
    gatewayObserver?.next(authUser());
    await vi.waitFor(() => expect(error).toHaveBeenCalledWith(permissionError));

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ uid: 'user-1' }));
  });

  it('reauthenticates password accounts before changing their password', async () => {
    const profile = profileRepositoryDouble();
    const updatePasswordWithReauthentication = vi.fn(() => Promise.resolve());
    const service = new AuthService(
      gatewayDouble({ updatePasswordWithReauthentication }),
      profile.repository,
      { phoneAuthEnabled: false },
    );

    await service.updatePassword({ currentPassword: 'old-password', newPassword: 'new-password' });

    expect(updatePasswordWithReauthentication).toHaveBeenCalledWith('old-password', 'new-password');
  });

  it('does not offer a local password change to Google-only accounts', async () => {
    const profile = profileRepositoryDouble();
    const updatePasswordWithReauthentication = vi.fn(() => Promise.resolve());
    const service = new AuthService(
      gatewayDouble({
        getCurrentUser: () => authUser({ providerIds: ['google.com'] }),
        updatePasswordWithReauthentication,
      }),
      profile.repository,
      { phoneAuthEnabled: false },
    );

    await expect(
      service.updatePassword({ currentPassword: 'old-password', newPassword: 'new-password' }),
    ).rejects.toMatchObject({ code: 'password_provider_required' });
    expect(updatePasswordWithReauthentication).not.toHaveBeenCalled();
  });

  it('requires and forwards the current password before deleting a password account', async () => {
    const profile = profileRepositoryDouble();
    const reauthenticateForAccountDeletion = vi.fn(() => Promise.resolve());
    const service = new AuthService(
      gatewayDouble({ reauthenticateForAccountDeletion }),
      profile.repository,
      { phoneAuthEnabled: false },
    );

    await expect(
      service.reauthenticateForAccountDeletion({ currentPassword: '  ' }),
    ).rejects.toMatchObject({ code: 'current_password_required' });
    await service.reauthenticateForAccountDeletion({ currentPassword: ' secret-password ' });

    expect(reauthenticateForAccountDeletion).toHaveBeenCalledOnce();
    expect(reauthenticateForAccountDeletion).toHaveBeenCalledWith(' secret-password ');
  });

  it('reauthenticates Google accounts without requesting a local password', async () => {
    const profile = profileRepositoryDouble();
    const reauthenticateForAccountDeletion = vi.fn(() => Promise.resolve());
    const service = new AuthService(
      gatewayDouble({
        getCurrentUser: () => authUser({ providerIds: ['google.com'] }),
        reauthenticateForAccountDeletion,
      }),
      profile.repository,
      { phoneAuthEnabled: false },
    );

    await service.reauthenticateForAccountDeletion({});

    expect(reauthenticateForAccountDeletion).toHaveBeenCalledWith(null);
  });

  it('deletes the current Firebase credential only through the explicit operation', async () => {
    const profile = profileRepositoryDouble();
    const deleteCurrentUser = vi.fn(() => Promise.resolve());
    const service = new AuthService(gatewayDouble({ deleteCurrentUser }), profile.repository, {
      phoneAuthEnabled: false,
    });

    await service.deleteCurrentUser('user-1');

    expect(deleteCurrentUser).toHaveBeenCalledOnce();
  });

  it('does not delete a credential if the authenticated identity changed', async () => {
    const profile = profileRepositoryDouble();
    const deleteCurrentUser = vi.fn(() => Promise.resolve());
    const service = new AuthService(
      gatewayDouble({
        deleteCurrentUser,
        getCurrentUser: () => authUser({ uid: 'user-2' }),
      }),
      profile.repository,
      { phoneAuthEnabled: false },
    );

    await expect(service.deleteCurrentUser('user-1')).rejects.toMatchObject({
      code: 'account_identity_changed',
    });
    expect(deleteCurrentUser).not.toHaveBeenCalled();
  });

  it('does not reveal whether an email exists during password recovery', async () => {
    const profile = profileRepositoryDouble();
    const service = new AuthService(
      gatewayDouble({
        sendPasswordReset: vi.fn(() => Promise.reject(firebaseError('auth/user-not-found'))),
      }),
      profile.repository,
      { phoneAuthEnabled: false },
    );

    await expect(service.sendPasswordReset('unknown@example.com')).resolves.toBeUndefined();
  });

  it('keeps official phone OTP unavailable while its feature flag is disabled', async () => {
    const profile = profileRepositoryDouble();
    const requestPhoneOtp = vi.fn<AuthGateway['requestPhoneOtp']>();
    const service = new AuthService(gatewayDouble({ requestPhoneOtp }), profile.repository, {
      phoneAuthEnabled: false,
    });

    await expect(
      service.requestPhoneOtp({
        phoneNumber: '+5511999999999',
        applicationVerifier,
      }),
    ).rejects.toMatchObject({ code: 'phone_authentication_disabled' });
    expect(requestPhoneOtp).not.toHaveBeenCalled();
  });

  it('provisions the profile after confirming an enabled official phone OTP', async () => {
    const profile = profileRepositoryDouble();
    const phoneUser = authUser({
      displayName: null,
      email: null,
      phoneNumber: '+5511999999999',
      providerIds: ['phone'],
    });
    const confirm = vi.fn(() => Promise.resolve(phoneUser));
    const requestPhoneOtp = vi.fn(
      (): Promise<PhoneOtpConfirmation> => Promise.resolve({ confirm }),
    );
    const service = new AuthService(gatewayDouble({ requestPhoneOtp }), profile.repository, {
      phoneAuthEnabled: true,
    });

    const session = await service.requestPhoneOtp({
      phoneNumber: '+5511999999999',
      applicationVerifier,
    });
    await session.confirm('123456');

    expect(confirm).toHaveBeenCalledWith('123456');
    expect(profile.ensureProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        uid: 'user-1',
        email: null,
        phoneNumber: '+5511999999999',
      }),
    );
  });
});
