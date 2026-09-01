import { render, screen } from '@testing-library/react';

import { UiProvider } from '@/app/providers';
import { AuthProvider, type AuthService, type AuthUser } from '@/features/auth';
import { ListFeatureProvider, type ListRepository } from '@/features/lists';
import { SearchFeatureProvider, type SearchService } from '@/features/search';

import { AppRouter } from './AppRouter';

const authenticatedUser: AuthUser = {
  uid: 'user-a',
  displayName: 'Ana',
  email: 'ana@example.com',
  emailVerified: true,
  phoneNumber: null,
  photoURL: null,
  providerIds: ['password'],
};

function authServiceFor(user: AuthUser | null): AuthService {
  return {
    phoneAuthEnabled: false,
    observeAuthState: (observer: { next(value: AuthUser | null): void }) => {
      observer.next(user);
      return () => undefined;
    },
    observeProfile: (_uid: string, observer: { next(value: null): void }) => {
      observer.next(null);
      return () => undefined;
    },
  } as unknown as AuthService;
}

function renderRouter(user: AuthUser | null) {
  const listRepository = {
    watchAccessibleLists: (
      _input: unknown,
      observer: {
        next(value: {
          lists: readonly never[];
          hasMore: boolean;
          fromCache: boolean;
          hasPendingWrites: boolean;
        }): void;
      },
    ) => {
      observer.next({ lists: [], hasMore: false, fromCache: false, hasPendingWrites: false });
      return () => undefined;
    },
  } as unknown as ListRepository;
  const searchService: SearchService = {
    search: () =>
      Promise.resolve({
        query: 'teste',
        lists: { results: [], nextCursor: null, fromCache: false, hasPendingWrites: false },
        catalog: { results: [], nextCursor: null, fromCache: false, hasPendingWrites: false },
        history: { results: [], nextCursor: null, fromCache: false, hasPendingWrites: false },
        fromCache: false,
        hasPendingWrites: false,
      }),
    continueSearch: () => Promise.reject(new Error('Não há cursor no teste.')),
  };

  return render(
    <UiProvider>
      <AuthProvider service={authServiceFor(user)}>
        <ListFeatureProvider actorUid="user-a" repository={listRepository}>
          <SearchFeatureProvider actorUid="user-a" service={searchService}>
            <AppRouter />
          </SearchFeatureProvider>
        </ListFeatureProvider>
      </AuthProvider>
    </UiProvider>,
  );
}

describe('AppRouter', () => {
  it('redirects the public entry route to login', async () => {
    window.history.pushState({}, '', '/');

    renderRouter(null);

    expect(
      await screen.findByRole('heading', { name: 'Entrar no Junto Lista' }, { timeout: 3_000 }),
    ).toBeInTheDocument();
  });

  it('renders the responsive app shell for authenticated application routes', async () => {
    window.history.pushState({}, '', '/app/lists');

    renderRouter(authenticatedUser);

    expect(
      await screen.findByRole('heading', { name: 'Minhas listas' }, { timeout: 3_000 }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('navigation').length).toBeGreaterThan(0);
  });

  it('renders the real global search route', async () => {
    window.history.pushState({}, '', '/app/search');

    renderRouter(authenticatedUser);

    expect(
      await screen.findByRole('heading', { name: 'Buscar' }, { timeout: 3_000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Pesquisa global' })).toBeInTheDocument();
  });
});
