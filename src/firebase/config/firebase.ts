import { getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

import { getAppEnvironment, type AppEnvironment } from '../../app/config/env';

export type FirestorePersistenceMode = 'persistent-multi-tab' | 'memory';

export type FirestorePersistenceFallbackReason =
  | 'non-browser-runtime'
  | 'indexeddb-unavailable'
  | 'persistent-cache-initialization-failed';

/**
 * Describes the cache selected during Firestore initialization. `configuredMode`
 * records the SDK configuration, while `persistentCacheCapable` is the browser
 * capability detected synchronously. Browsers may still reject IndexedDB later
 * (for example, because of a privacy policy), which repository/UI code must
 * surface from the resulting Firestore operation.
 */
export interface FirestorePersistenceState {
  readonly requestedMode: 'persistent-multi-tab';
  readonly configuredMode: FirestorePersistenceMode;
  readonly persistentCacheCapable: boolean;
  readonly fallbackReason: FirestorePersistenceFallbackReason | null;
}

export interface FirebaseRuntime {
  readonly app: FirebaseApp;
  readonly auth: Auth;
  readonly db: Firestore;
  readonly firestorePersistenceState: FirestorePersistenceState;
  readonly firebaseEmulatorState: {
    readonly enabled: boolean;
    readonly authConnected: boolean;
    readonly firestoreConnected: boolean;
  };
}

interface FirebaseRuntimeState {
  readonly app: FirebaseApp;
  readonly auth: Auth;
  readonly db: Firestore;
  readonly configurationKey: string;
  readonly persistence: FirestorePersistenceState;
  readonly emulatorConnections: {
    auth: boolean;
    firestore: boolean;
  };
}

type ShoplistGlobal = typeof globalThis & {
  __shoplistFirebaseRuntime__?: FirebaseRuntimeState;
};

const runtimeGlobal = globalThis as ShoplistGlobal;

function createFirebaseOptions(environment: AppEnvironment): FirebaseOptions {
  return {
    apiKey: environment.firebase.apiKey,
    authDomain: environment.firebase.authDomain,
    projectId: environment.firebase.projectId,
    storageBucket: environment.firebase.storageBucket,
    messagingSenderId: environment.firebase.messagingSenderId,
    appId: environment.firebase.appId,
  };
}

function createConfigurationKey(environment: AppEnvironment): string {
  return JSON.stringify({
    projectId: environment.firebase.projectId,
    appId: environment.firebase.appId,
    emulators: environment.firebaseEmulators,
  });
}

function detectPersistenceCapability(): Pick<
  FirestorePersistenceState,
  'persistentCacheCapable' | 'fallbackReason'
> {
  if (typeof window === 'undefined') {
    return {
      persistentCacheCapable: false,
      fallbackReason: 'non-browser-runtime',
    };
  }

  try {
    if (typeof window.indexedDB !== 'undefined') {
      return {
        persistentCacheCapable: true,
        fallbackReason: null,
      };
    }
  } catch {
    // Some privacy policies expose `window.indexedDB` but deny access to it.
  }

  return {
    persistentCacheCapable: false,
    fallbackReason: 'indexeddb-unavailable',
  };
}

function createPersistentCacheInitializationError(cause: unknown): Error {
  return new Error(
    'Não foi possível inicializar o cache persistente nem o cache em memória do Firestore.',
    { cause },
  );
}

function initializeDatabase(firebaseApp: FirebaseApp): {
  readonly db: Firestore;
  readonly persistence: FirestorePersistenceState;
} {
  const capability = detectPersistenceCapability();

  if (!capability.persistentCacheCapable) {
    return {
      db: initializeFirestore(firebaseApp, {
        localCache: memoryLocalCache(),
      }),
      persistence: Object.freeze({
        requestedMode: 'persistent-multi-tab',
        configuredMode: 'memory',
        ...capability,
      }),
    };
  }

  try {
    return {
      db: initializeFirestore(firebaseApp, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      }),
      persistence: Object.freeze({
        requestedMode: 'persistent-multi-tab',
        configuredMode: 'persistent-multi-tab',
        ...capability,
      }),
    };
  } catch (persistentCacheError: unknown) {
    try {
      return {
        db: initializeFirestore(firebaseApp, {
          localCache: memoryLocalCache(),
        }),
        persistence: Object.freeze({
          requestedMode: 'persistent-multi-tab',
          configuredMode: 'memory',
          persistentCacheCapable: false,
          fallbackReason: 'persistent-cache-initialization-failed',
        }),
      };
    } catch {
      throw createPersistentCacheInitializationError(persistentCacheError);
    }
  }
}

function createRuntime(
  configurationKey: string,
  environment: AppEnvironment,
): FirebaseRuntimeState {
  if (getApps().length > 0) {
    throw new Error(
      'O Firebase já foi inicializado fora de src/firebase/config/firebase.ts. ' +
        'Centralize a inicialização neste módulo para preservar o cache offline e a conexão segura aos emuladores.',
    );
  }

  const firebaseApp = initializeApp(createFirebaseOptions(environment));
  const initializedDatabase = initializeDatabase(firebaseApp);

  return {
    app: firebaseApp,
    auth: getAuth(firebaseApp),
    db: initializedDatabase.db,
    configurationKey,
    persistence: initializedDatabase.persistence,
    emulatorConnections: {
      auth: false,
      firestore: false,
    },
  };
}

function connectConfiguredEmulators(
  runtime: FirebaseRuntimeState,
  environment: AppEnvironment,
): void {
  if (!environment.firebaseEmulators.enabled) {
    return;
  }

  const { host, authPort, firestorePort } = environment.firebaseEmulators;

  if (!runtime.emulatorConnections.auth) {
    connectAuthEmulator(runtime.auth, `http://${host}:${authPort}`, {
      disableWarnings: true,
    });
    runtime.emulatorConnections.auth = true;
  }

  if (!runtime.emulatorConnections.firestore) {
    connectFirestoreEmulator(runtime.db, host, firestorePort);
    runtime.emulatorConnections.firestore = true;
  }
}

function getOrCreateRuntime(): FirebaseRuntimeState {
  const environment = getAppEnvironment();
  const configurationKey = createConfigurationKey(environment);
  const existingRuntime = runtimeGlobal.__shoplistFirebaseRuntime__;

  if (existingRuntime !== undefined && existingRuntime.configurationKey !== configurationKey) {
    throw new Error(
      'A configuração do Firebase mudou depois da inicialização. ' +
        'Recarregue a aplicação para aplicar o novo ambiente com segurança.',
    );
  }

  const runtime = existingRuntime ?? createRuntime(configurationKey, environment);
  runtimeGlobal.__shoplistFirebaseRuntime__ = runtime;
  connectConfiguredEmulators(runtime, environment);
  return runtime;
}

/**
 * Initializes Firebase on first use, inside the React error boundary. Keeping
 * module evaluation side-effect free lets configuration errors be rendered as
 * actionable UI instead of aborting the application before React starts.
 */
export function getFirebaseRuntime(): FirebaseRuntime {
  const environment = getAppEnvironment();
  const runtime = getOrCreateRuntime();

  return Object.freeze({
    app: runtime.app,
    auth: runtime.auth,
    db: runtime.db,
    firestorePersistenceState: runtime.persistence,
    firebaseEmulatorState: Object.freeze({
      enabled: environment.firebaseEmulators.enabled,
      authConnected: runtime.emulatorConnections.auth,
      firestoreConnected: runtime.emulatorConnections.firestore,
    }),
  });
}
