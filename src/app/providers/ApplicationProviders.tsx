import { useMemo, type PropsWithChildren } from 'react';

import { AuthProvider } from '@/features/auth/context/AuthProvider';
import { useAuth } from '@/features/auth/context/AuthContext';
import { createFirebaseAuthService } from '@/features/auth/infrastructure/createFirebaseAuthService';
import type { AuthService } from '@/features/auth/services/AuthService';
import { CatalogFeatureProvider } from '@/features/catalog/ui/CatalogFeatureProvider';
import { HistoryFeatureProvider } from '@/features/history/ui/HistoryFeatureProvider';
import { ItemFeatureProvider } from '@/features/items/ui/ItemFeatureProvider';
import { ListFeatureProvider } from '@/features/lists/ui/ListFeatureProvider';
import { AccountDeletionEligibilityProvider } from '@/features/profile/services/AccountDeletionEligibilityProvider';
import { SearchFeatureProvider } from '@/features/search/ui/SearchFeatureProvider';
import type { SharingActor } from '@/features/sharing/domain/sharingTypes';
import { SharingFeatureProvider } from '@/features/sharing/ui/SharingFeatureProvider';
import { ShoppingFeatureProvider } from '@/features/shopping/ui/ShoppingFeatureProvider';
import { SyncProvider } from '@/features/sync/ui/SyncProvider';
import { getFirebaseRuntime } from '@/firebase/config/firebase';
import {
  FirestoreAccountDeletionRepository,
  FirestoreCatalogUsageRepository,
  FirestoreGlobalCatalogRepository,
  FirestoreHistoryRepository,
  FirestoreItemReferenceRepository,
  FirestoreItemRepository,
  FirestoreListRepository,
  FirestorePersonalCatalogRepository,
  FirestoreSearchService,
  FirestoreSharingRepository,
  FirestoreShoppingRepository,
  FirestoreUserProfileRepository,
} from '@/firebase/repositories';
import type { Firestore } from 'firebase/firestore';

interface ApplicationServices {
  readonly authService: AuthService;
  readonly db: Firestore;
  readonly globalCatalogRepository: FirestoreGlobalCatalogRepository;
  readonly persistentCacheEnabled: boolean;
}

let cachedServices: ApplicationServices | undefined;

function getApplicationServices(): ApplicationServices {
  if (cachedServices !== undefined) return cachedServices;

  const runtime = getFirebaseRuntime();
  const profileRepository = new FirestoreUserProfileRepository(runtime.db);
  cachedServices = Object.freeze({
    authService: createFirebaseAuthService(runtime.auth, profileRepository),
    db: runtime.db,
    globalCatalogRepository: new FirestoreGlobalCatalogRepository(runtime.db),
    persistentCacheEnabled:
      runtime.firestorePersistenceState.configuredMode === 'persistent-multi-tab',
  });
  return cachedServices;
}

function AuthenticatedFeatureProviders({
  children,
  services,
  actor,
}: PropsWithChildren<{
  readonly services: ApplicationServices;
  readonly actor: SharingActor;
}>) {
  const repositories = useMemo(
    () => ({
      catalogUsage: new FirestoreCatalogUsageRepository(services.db, actor.uid),
      accountDeletion: new FirestoreAccountDeletionRepository(services.db, actor.uid),
      itemReferences: new FirestoreItemReferenceRepository(services.db, actor.uid),
      items: new FirestoreItemRepository(services.db, actor.uid, actor.displayName),
      history: new FirestoreHistoryRepository(services.db, actor.uid),
      lists: new FirestoreListRepository(services.db, actor.uid),
      personalCatalog: new FirestorePersonalCatalogRepository(services.db, actor.uid),
      search: new FirestoreSearchService(services.db, actor.uid),
      sharing: new FirestoreSharingRepository(services.db, actor.uid),
      shopping: new FirestoreShoppingRepository(services.db, actor.uid),
    }),
    [actor.displayName, actor.uid, services.db],
  );

  return (
    <AccountDeletionEligibilityProvider port={repositories.accountDeletion}>
      <SharingFeatureProvider actor={actor} repository={repositories.sharing}>
        <ListFeatureProvider
          actorDisplayName={actor.displayName}
          actorUid={actor.uid}
          repository={repositories.lists}
        >
          <CatalogFeatureProvider
            actorUid={actor.uid}
            globalRepository={services.globalCatalogRepository}
            personalRepository={repositories.personalCatalog}
            usageRepository={repositories.catalogUsage}
          >
            <ItemFeatureProvider
              actorUid={actor.uid}
              globalCatalogRepository={services.globalCatalogRepository}
              listRepository={repositories.lists}
              personalCatalogRepository={repositories.personalCatalog}
              referenceRepository={repositories.itemReferences}
              repository={repositories.items}
              usageRepository={repositories.catalogUsage}
            >
              <ShoppingFeatureProvider
                actorDisplayName={actor.displayName}
                actorUid={actor.uid}
                repository={repositories.shopping}
              >
                <HistoryFeatureProvider actorUid={actor.uid} repository={repositories.history}>
                  <SearchFeatureProvider actorUid={actor.uid} service={repositories.search}>
                    {children}
                  </SearchFeatureProvider>
                </HistoryFeatureProvider>
              </ShoppingFeatureProvider>
            </ItemFeatureProvider>
          </CatalogFeatureProvider>
        </ListFeatureProvider>
      </SharingFeatureProvider>
    </AccountDeletionEligibilityProvider>
  );
}

function SessionFeatureProviders({
  children,
  services,
}: PropsWithChildren<{ readonly services: ApplicationServices }>) {
  const { profile, user } = useAuth();
  const actor = useMemo<SharingActor | null>(
    () =>
      user === null
        ? null
        : {
            uid: user.uid,
            displayName: profile?.displayName ?? user.displayName ?? 'Pessoa',
            email: user.email,
            emailVerified: user.emailVerified,
            photoURL: profile?.photoURL ?? user.photoURL,
          },
    [profile?.displayName, profile?.photoURL, user],
  );

  if (actor === null) return children;

  return (
    <AuthenticatedFeatureProviders actor={actor} services={services}>
      {children}
    </AuthenticatedFeatureProviders>
  );
}

/** Composes real application adapters while keeping feature providers injectable in tests. */
export function ApplicationProviders({ children }: PropsWithChildren) {
  const services = getApplicationServices();
  return (
    <SyncProvider firestore={services.db} persistentCacheEnabled={services.persistentCacheEnabled}>
      <AuthProvider service={services.authService}>
        <SessionFeatureProviders services={services}>{children}</SessionFeatureProviders>
      </AuthProvider>
    </SyncProvider>
  );
}
