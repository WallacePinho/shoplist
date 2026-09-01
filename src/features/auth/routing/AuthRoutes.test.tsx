import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { UiProvider } from '@/app/providers';
import type { UserProfileRepository } from '@/features/profile';

import { AuthProvider } from '../context';
import type { AuthStateObserver, AuthUser, PhoneOtpConfirmation } from '../domain';
import { AuthService, type AuthGateway } from '../services';
import { ProtectedRoute, PublicOnlyRoute } from './AuthRoutes';

function user(): AuthUser {
  return {
    uid: 'user-1',
    displayName: 'Wallace',
    email: 'wallace@example.com',
    emailVerified: true,
    phoneNumber: null,
    photoURL: null,
    providerIds: ['password'],
  };
}

function firebaseError(code: string): Error & { code: string } {
  return Object.assign(new Error(code), { code });
}

function createHarness(options: { profileProvisioningFails?: boolean } = {}) {
  let observer: AuthStateObserver | undefined;
  const gateway: AuthGateway = {
    subscribe: (nextObserver) => {
      observer = nextObserver;
      return () => undefined;
    },
    getCurrentUser: () => null,
    registerWithEmail: () => Promise.resolve(user()),
    loginWithEmail: () => Promise.resolve(user()),
    loginWithGoogle: () => Promise.resolve(user()),
    sendPasswordReset: () => Promise.resolve(),
    logout: () => Promise.resolve(),
    sendVerificationEmail: () => Promise.resolve(),
    updateDisplayName: (displayName) => Promise.resolve({ ...user(), displayName }),
    updatePasswordWithReauthentication: () => Promise.resolve(),
    reauthenticateForAccountDeletion: () => Promise.resolve(),
    deleteCurrentUser: () => Promise.resolve(),
    requestPhoneOtp: (): Promise<PhoneOtpConfirmation> =>
      Promise.resolve({ confirm: () => Promise.resolve(user()) }),
  };
  const repository: UserProfileRepository = {
    ensureProfile: options.profileProvisioningFails
      ? () => Promise.reject(firebaseError('unavailable'))
      : () => Promise.resolve(),
    get: () => Promise.resolve(null),
    subscribe: () => () => undefined,
    updateProfile: () => Promise.resolve(),
    updatePreferences: () => Promise.resolve(),
  };

  return {
    emit: (nextUser: AuthUser | null) => {
      if (observer === undefined) {
        throw new Error('O observer de autenticação ainda não foi registrado.');
      }
      observer.next(nextUser);
    },
    service: new AuthService(gateway, repository, { phoneAuthEnabled: false }),
  };
}

function renderProtectedRoute(service: AuthService) {
  return render(
    <UiProvider>
      <AuthProvider service={service}>
        <MemoryRouter initialEntries={['/private']}>
          <Routes>
            <Route path="/auth/login" element={<div>Tela de entrada</div>} />
            <Route element={<ProtectedRoute />}>
              <Route path="/private" element={<div>Conteúdo privado</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </UiProvider>,
  );
}

describe('authentication route guards', () => {
  it('shows a session check before redirecting unauthenticated users', async () => {
    const harness = createHarness();
    renderProtectedRoute(harness.service);

    expect(screen.getByText('Verificando sua sessão...')).toBeInTheDocument();
    act(() => harness.emit(null));

    expect(await screen.findByText('Tela de entrada')).toBeInTheDocument();
  });

  it('renders cached private content even when profile reconciliation is offline', async () => {
    const harness = createHarness({ profileProvisioningFails: true });
    renderProtectedRoute(harness.service);

    act(() => harness.emit(user()));

    expect(await screen.findByText('Conteúdo privado')).toBeInTheDocument();
    expect(screen.queryByText('Tela de entrada')).not.toBeInTheDocument();
  });

  it('returns authenticated users from a public-only route to the original internal URL', async () => {
    const harness = createHarness();

    render(
      <UiProvider>
        <AuthProvider service={harness.service}>
          <MemoryRouter
            initialEntries={[
              {
                pathname: '/auth/login',
                state: { from: { pathname: '/private', search: '?tab=items' } },
              },
            ]}
          >
            <Routes>
              <Route element={<PublicOnlyRoute />}>
                <Route path="/auth/login" element={<div>Entrada pública</div>} />
              </Route>
              <Route path="/private" element={<div>Destino interno</div>} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </UiProvider>,
    );

    act(() => harness.emit(user()));

    expect(await screen.findByText('Destino interno')).toBeInTheDocument();
  });
});
