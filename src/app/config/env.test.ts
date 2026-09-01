import { describe, expect, it } from 'vitest';

import {
  EnvironmentConfigurationError,
  parseAppEnvironment,
  parseBooleanEnvironmentValue,
  type EnvironmentSource,
} from './env';

const validEnvironment: EnvironmentSource = {
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'shoplist.test',
  VITE_FIREBASE_PROJECT_ID: 'shoplist-test',
  VITE_FIREBASE_STORAGE_BUCKET: 'shoplist-test.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123456789',
  VITE_FIREBASE_APP_ID: '1:123456789:web:abc',
};

describe('parseAppEnvironment', () => {
  it('parses Firebase config and applies safe emulator defaults', () => {
    expect(parseAppEnvironment(validEnvironment)).toEqual({
      firebase: {
        apiKey: 'api-key',
        authDomain: 'shoplist.test',
        projectId: 'shoplist-test',
        storageBucket: 'shoplist-test.appspot.com',
        messagingSenderId: '123456789',
        appId: '1:123456789:web:abc',
      },
      firebaseEmulators: {
        enabled: false,
        host: '127.0.0.1',
        authPort: 9099,
        firestorePort: 8080,
      },
    });
  });

  it('accepts an explicit emulator host and ports', () => {
    const parsed = parseAppEnvironment({
      ...validEnvironment,
      VITE_USE_FIREBASE_EMULATORS: ' true ',
      VITE_FIREBASE_EMULATOR_HOST: '10.0.2.2',
      VITE_FIREBASE_AUTH_EMULATOR_PORT: '9199',
      VITE_FIRESTORE_EMULATOR_PORT: '8180',
    });

    expect(parsed.firebaseEmulators).toEqual({
      enabled: true,
      host: '10.0.2.2',
      authPort: 9199,
      firestorePort: 8180,
    });
  });

  it('reports every missing Firebase variable in one actionable error', () => {
    expect.assertions(2);

    try {
      parseAppEnvironment({});
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(EnvironmentConfigurationError);
      expect(String(error)).toContain('Copie .env.example para .env.local');
    }
  });

  it('rejects protocols in the emulator host and invalid ports', () => {
    expect(() =>
      parseAppEnvironment({
        ...validEnvironment,
        VITE_FIREBASE_EMULATOR_HOST: 'http://localhost',
        VITE_FIREBASE_AUTH_EMULATOR_PORT: 'zero',
      }),
    ).toThrow(EnvironmentConfigurationError);
  });
});

describe('parseBooleanEnvironmentValue', () => {
  it('uses the default only for an absent value', () => {
    expect(parseBooleanEnvironmentValue(undefined, 'FEATURE_FLAG', true)).toBe(true);
    expect(parseBooleanEnvironmentValue('false', 'FEATURE_FLAG', true)).toBe(false);
  });

  it('rejects ambiguous values', () => {
    expect(() => parseBooleanEnvironmentValue('yes', 'FEATURE_FLAG', false)).toThrow(
      'FEATURE_FLAG deve ser "true" ou "false".',
    );
  });
});
