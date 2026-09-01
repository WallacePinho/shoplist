import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { UiProvider } from '@/app/providers';
import type { UserProfileRepository } from '@/features/profile';

import { AuthProvider } from '../context';
import type { AuthUser, PhoneOtpConfirmation } from '../domain';
import { AuthService, type AuthGateway } from '../services';
import { LoginPage } from './LoginPage';

function user(): AuthUser {
  return {
    uid: 'user-1',
    displayName: 'Wallace',
    email: 'wallace@example.com',
    emailVerified: false,
    phoneNumber: null,
    photoURL: null,
    providerIds: ['password'],
  };
}

function renderLogin(loginWithEmail: AuthGateway['loginWithEmail']) {
  const gateway: AuthGateway = {
    subscribe: () => () => undefined,
    getCurrentUser: () => null,
    registerWithEmail: () => Promise.resolve(user()),
    loginWithEmail,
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
    ensureProfile: () => Promise.resolve(),
    get: () => Promise.resolve(null),
    subscribe: () => () => undefined,
    updateProfile: () => Promise.resolve(),
    updatePreferences: () => Promise.resolve(),
  };

  return render(
    <UiProvider>
      <AuthProvider service={new AuthService(gateway, repository, { phoneAuthEnabled: false })}>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthProvider>
    </UiProvider>,
  );
}

describe('LoginPage', () => {
  it('validates required fields in Portuguese', async () => {
    const interaction = userEvent.setup();
    const loginWithEmail = vi.fn<AuthGateway['loginWithEmail']>();
    renderLogin(loginWithEmail);

    await interaction.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Informe um e-mail válido.')).toBeInTheDocument();
    expect(screen.getByText('Informe sua senha.')).toBeInTheDocument();
    expect(loginWithEmail).not.toHaveBeenCalled();
  });

  it('normalizes credentials and maps Firebase failures without exposing technical errors', async () => {
    const interaction = userEvent.setup();
    const loginWithEmail = vi.fn<AuthGateway['loginWithEmail']>().mockRejectedValue({
      code: 'auth/invalid-credential',
    });
    renderLogin(loginWithEmail);

    await interaction.type(screen.getByLabelText('E-mail'), '  PERSON@Example.COM ');
    await interaction.type(screen.getByLabelText('Senha'), 'wrong-password');
    await interaction.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    expect(screen.queryByText(/auth\/invalid-credential/i)).not.toBeInTheDocument();
    expect(loginWithEmail).toHaveBeenCalledWith('person@example.com', 'wrong-password');
  });
});
