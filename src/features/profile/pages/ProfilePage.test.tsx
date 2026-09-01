import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { UiProvider } from '@/app/providers';
import { AuthContext, type AuthContextValue, type AuthUser } from '@/features/auth';
import {
  SyncContext,
  type EndSessionOptions,
  type EndSessionResult,
  type SyncContextValue,
} from '@/features/sync';
import type { AccountDeletionPort } from '@/features/profile/services';

import { ProfilePage } from './ProfilePage';

const user: AuthUser = {
  uid: 'user-a',
  displayName: 'Ana',
  email: 'ana@example.com',
  emailVerified: true,
  phoneNumber: null,
  photoURL: null,
  providerIds: ['password'],
};

function authValue(
  logout: () => Promise<void>,
  overrides: Partial<AuthContextValue> = {},
): AuthContextValue {
  return {
    status: 'authenticated',
    user,
    error: null,
    profileStatus: 'ready',
    profile: null,
    profileError: null,
    phoneAuthEnabled: false,
    registerWithEmail: () => Promise.reject(new Error('Fora do escopo deste teste.')),
    loginWithEmail: () => Promise.reject(new Error('Fora do escopo deste teste.')),
    loginWithGoogle: () => Promise.reject(new Error('Fora do escopo deste teste.')),
    sendPasswordReset: () => Promise.resolve(),
    logout,
    sendVerificationEmail: () => Promise.resolve(),
    updatePassword: () => Promise.resolve(),
    updateDisplayName: () => Promise.resolve(user),
    updatePreferences: () => Promise.resolve(),
    reauthenticateForAccountDeletion: () => Promise.resolve(user.uid),
    deleteCurrentUser: () => Promise.resolve(),
    ...overrides,
  };
}

function syncValue(
  endSession: (options: EndSessionOptions) => Promise<EndSessionResult>,
  overrides: Partial<SyncContextValue> = {},
): SyncContextValue {
  return {
    state: 'offline',
    hasPendingWrites: true,
    hasCachedData: true,
    label: 'Offline',
    description: 'Alterações aguardam conexão.',
    lastServerConfirmationAt: null,
    retry: () => Promise.resolve(),
    reportError: () => undefined,
    clearError: () => undefined,
    setSource: () => undefined,
    endSession,
    ...overrides,
  };
}

describe('ProfilePage session safety', () => {
  it('exposes every settings area from the account hub', () => {
    render(
      <UiProvider>
        <MemoryRouter>
          <AuthContext.Provider value={authValue(() => Promise.resolve())}>
            <ProfilePage />
          </AuthContext.Provider>
        </MemoryRouter>
      </UiProvider>,
    );

    const destinations = [
      ['Configurar tema', '/app/settings/appearance'],
      ['Configurar preferências de listas', '/app/settings/lists'],
      ['Organizar categorias de listas', '/app/settings/list-categories'],
      ['Ver convites pendentes', '/app/invitations'],
      ['Configurar catálogo e referências', '/app/settings/catalog'],
      ['Ver estado de sincronização', '/app/settings/sync'],
      ['Gerenciar dados', '/app/settings/data'],
      ['Ver informações do aplicativo', '/app/settings/about'],
    ] as const;

    for (const [name, href] of destinations) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
    }
    expect(screen.getByRole('button', { name: 'Sair' })).toBeEnabled();
    expect(screen.getByRole('heading', { name: 'Excluir conta' })).toBeInTheDocument();
  });

  it('requires explicit confirmation before discarding offline writes on logout', async () => {
    const browserUser = userEvent.setup();
    const logout = vi.fn(() => Promise.resolve());
    const endSession = vi.fn(async (options: EndSessionOptions): Promise<EndSessionResult> => {
      if (!options.discardPendingWrites) return 'discard-confirmation-required';
      await options.signOut();
      return 'completed';
    });

    render(
      <UiProvider>
        <MemoryRouter>
          <AuthContext.Provider value={authValue(logout)}>
            <SyncContext.Provider value={syncValue(endSession)}>
              <ProfilePage />
            </SyncContext.Provider>
          </AuthContext.Provider>
        </MemoryRouter>
      </UiProvider>,
    );

    await browserUser.click(screen.getByRole('button', { name: 'Sair' }));

    expect(
      await screen.findByRole('alertdialog', {
        name: 'Descartar alterações não sincronizadas?',
      }),
    ).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();

    await browserUser.click(screen.getByRole('button', { name: 'Descartar e sair' }));

    await waitFor(() => expect(logout).toHaveBeenCalledOnce());
    expect(endSession).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ discardPendingWrites: false }),
    );
    expect(endSession).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ discardPendingWrites: true }),
    );
  });

  it('explains when another tab prevents safe cache cleanup', async () => {
    const browserUser = userEvent.setup();
    const cleanupError = Object.assign(new Error('IndexedDB is active.'), {
      code: 'failed-precondition',
    });
    const endSession = vi.fn(() => Promise.reject(cleanupError));

    render(
      <UiProvider>
        <MemoryRouter>
          <AuthContext.Provider value={authValue(() => Promise.resolve())}>
            <SyncContext.Provider value={syncValue(endSession)}>
              <ProfilePage />
            </SyncContext.Provider>
          </AuthContext.Provider>
        </MemoryRouter>
      </UiProvider>,
    );

    await browserUser.click(screen.getByRole('button', { name: 'Sair' }));

    expect(await screen.findByText(/Feche as outras abas do Junto Lista/)).toBeInTheDocument();
  });
});

describe('ProfilePage account deletion', () => {
  it('reauthenticates, removes Firestore data, clears the session and deletes Auth in order', async () => {
    const browserUser = userEvent.setup();
    const calls: string[] = [];
    const check = vi.fn<AccountDeletionPort['check']>().mockResolvedValue({
      eligible: true,
      blockers: [],
    });
    const deleteData = vi.fn<AccountDeletionPort['deleteData']>((command, onProgress) => {
      calls.push('delete-data');
      expect(command).toEqual({
        uid: user.uid,
        verifiedEmailNormalized: 'ana@example.com',
      });
      onProgress?.({ phase: 'personal_data', deletedDocuments: 7 });
      return Promise.resolve();
    });
    const port: AccountDeletionPort = { check, deleteData };
    const reauthenticateForAccountDeletion = vi.fn(() => {
      calls.push('reauthenticate');
      return Promise.resolve(user.uid);
    });
    const deleteCurrentUser = vi.fn((expectedUid: string) => {
      calls.push('delete-auth');
      expect(expectedUid).toBe(user.uid);
      return Promise.resolve();
    });
    const endSession = vi.fn(async (options: EndSessionOptions): Promise<EndSessionResult> => {
      calls.push('drain-before');
      await options.beforeTerminate?.();
      calls.push('drain-after');
      await options.signOut();
      return 'completed';
    });

    render(
      <UiProvider>
        <MemoryRouter>
          <AuthContext.Provider
            value={authValue(() => Promise.resolve(), {
              deleteCurrentUser,
              reauthenticateForAccountDeletion,
            })}
          >
            <SyncContext.Provider
              value={syncValue(endSession, {
                state: 'synced',
                hasPendingWrites: false,
                hasCachedData: false,
              })}
            >
              <ProfilePage accountDeletionEligibility={port} />
            </SyncContext.Provider>
          </AuthContext.Provider>
        </MemoryRouter>
      </UiProvider>,
    );

    await browserUser.click(screen.getByRole('button', { name: 'Verificar e excluir conta' }));
    expect(
      await screen.findByRole('alertdialog', { name: 'Excluir conta permanentemente?' }),
    ).toBeInTheDocument();

    await browserUser.type(screen.getByLabelText('Senha atual para confirmar'), 'my password');
    await browserUser.type(screen.getByLabelText('Digite EXCLUIR para confirmar'), 'EXCLUIR');
    await browserUser.click(screen.getByRole('button', { name: 'Excluir minha conta' }));

    await waitFor(() => expect(deleteCurrentUser).toHaveBeenCalledOnce());
    expect(reauthenticateForAccountDeletion).toHaveBeenCalledWith({
      currentPassword: 'my password',
    });
    expect(endSession).toHaveBeenCalledWith(
      expect.objectContaining({
        discardPendingWrites: false,
        requireOnline: true,
      }),
    );
    expect(calls).toEqual([
      'reauthenticate',
      'drain-before',
      'delete-data',
      'drain-after',
      'delete-auth',
    ]);
  });

  it('keeps all data untouched when the device is offline', async () => {
    const browserUser = userEvent.setup();
    const deleteData = vi.fn<AccountDeletionPort['deleteData']>(() => Promise.resolve());
    const port: AccountDeletionPort = {
      check: () => Promise.resolve({ eligible: true, blockers: [] }),
      deleteData,
    };
    const reauthenticateForAccountDeletion = vi.fn(() => Promise.resolve(user.uid));
    const endSession = vi.fn(() => Promise.resolve<EndSessionResult>('online-required'));

    render(
      <UiProvider>
        <MemoryRouter>
          <AuthContext.Provider
            value={authValue(() => Promise.resolve(), { reauthenticateForAccountDeletion })}
          >
            <SyncContext.Provider value={syncValue(endSession)}>
              <ProfilePage accountDeletionEligibility={port} />
            </SyncContext.Provider>
          </AuthContext.Provider>
        </MemoryRouter>
      </UiProvider>,
    );

    await browserUser.click(screen.getByRole('button', { name: 'Verificar e excluir conta' }));
    await browserUser.type(
      await screen.findByLabelText('Senha atual para confirmar'),
      'my password',
    );
    await browserUser.type(screen.getByLabelText('Digite EXCLUIR para confirmar'), 'EXCLUIR');
    await browserUser.click(screen.getByRole('button', { name: 'Excluir minha conta' }));

    expect(await screen.findByText(/Conecte este dispositivo à internet/)).toBeInTheDocument();
    expect(reauthenticateForAccountDeletion).not.toHaveBeenCalled();
    expect(deleteData).not.toHaveBeenCalled();
    expect(endSession).not.toHaveBeenCalled();
  });

  it('does not offer destructive confirmation while a shared list would be orphaned', async () => {
    const browserUser = userEvent.setup();
    const port: AccountDeletionPort = {
      check: () =>
        Promise.resolve({
          eligible: false,
          blockers: [{ code: 'owned_shared_lists', count: 2 }],
        }),
      deleteData: vi.fn(() => Promise.resolve()),
    };

    render(
      <UiProvider>
        <MemoryRouter>
          <AuthContext.Provider value={authValue(() => Promise.resolve())}>
            <ProfilePage accountDeletionEligibility={port} />
          </AuthContext.Provider>
        </MemoryRouter>
      </UiProvider>,
    );

    await browserUser.click(screen.getByRole('button', { name: 'Verificar e excluir conta' }));

    expect(await screen.findByText(/responsável por 2 listas compartilhadas/)).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});
