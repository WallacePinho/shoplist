import { randomUUID } from 'node:crypto';

import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  initializeAuth,
  inMemoryPersistence,
  signOut,
  type Auth,
} from 'firebase/auth';

import { FirebaseAuthGateway } from './FirebaseAuthGateway';

const PROJECT_ID = process.env.GCLOUD_PROJECT ?? 'shoplist-local';

let app: FirebaseApp;
let auth: Auth;
let gateway: FirebaseAuthGateway;

function authEmulatorUrl(): string {
  const configuredHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
  return configuredHost.startsWith('http://') || configuredHost.startsWith('https://')
    ? configuredHost
    : `http://${configuredHost}`;
}

function expectInvalidCredential(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  return (
    error.code === 'auth/invalid-credential' ||
    error.code === 'auth/user-not-found' ||
    error.code === 'auth/wrong-password'
  );
}

beforeAll(() => {
  app = initializeApp(
    {
      apiKey: 'shoplist-emulator-api-key',
      projectId: PROJECT_ID,
    },
    `auth-gateway-account-deletion-${randomUUID()}`,
  );
  auth = initializeAuth(app, { persistence: inMemoryPersistence });
  connectAuthEmulator(auth, authEmulatorUrl(), { disableWarnings: true });
  gateway = new FirebaseAuthGateway(auth);
});

afterAll(async () => {
  if (auth.currentUser !== null) await signOut(auth);
  await deleteApp(app);
});

describe('FirebaseAuthGateway against Authentication Emulator', () => {
  it('reauthenticates a password account and permanently invalidates its credential', async () => {
    const email = `account-deletion-${randomUUID()}@example.com`;
    const password = 'Senha segura 123!';

    const registeredUser = await gateway.registerWithEmail(email, password);
    expect(registeredUser).toMatchObject({ email, providerIds: ['password'] });

    await gateway.logout();
    const authenticatedUser = await gateway.loginWithEmail(email, password);
    expect(authenticatedUser.uid).toBe(registeredUser.uid);

    await expect(gateway.reauthenticateForAccountDeletion('senha-incorreta')).rejects.toSatisfy(
      expectInvalidCredential,
    );

    await expect(gateway.reauthenticateForAccountDeletion(password)).resolves.toBeUndefined();
    await expect(gateway.deleteCurrentUser()).resolves.toBeUndefined();
    expect(gateway.getCurrentUser()).toBeNull();

    await expect(gateway.loginWithEmail(email, password)).rejects.toSatisfy(
      expectInvalidCredential,
    );
  });
});
