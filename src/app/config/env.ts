const REQUIRED_FIREBASE_VARIABLES = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

const DEFAULT_AUTH_EMULATOR_PORT = 9099;
const DEFAULT_FIRESTORE_EMULATOR_PORT = 8080;
const DEFAULT_EMULATOR_HOST = '127.0.0.1';

type RequiredFirebaseVariable = (typeof REQUIRED_FIREBASE_VARIABLES)[number];

export type EnvironmentSource = Readonly<Record<string, string | undefined>>;

export interface FirebaseEnvironment {
  readonly apiKey: string;
  readonly authDomain: string;
  readonly projectId: string;
  readonly storageBucket: string;
  readonly messagingSenderId: string;
  readonly appId: string;
}

export interface FirebaseEmulatorEnvironment {
  readonly enabled: boolean;
  readonly host: string;
  readonly authPort: number;
  readonly firestorePort: number;
}

export interface AppEnvironment {
  readonly firebase: FirebaseEnvironment;
  readonly firebaseEmulators: FirebaseEmulatorEnvironment;
}

export class EnvironmentConfigurationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(
      [
        'Configuração de ambiente inválida.',
        'Copie .env.example para .env.local, preencha a configuração do Firebase e reinicie o servidor.',
        ...issues.map((issue) => `- ${issue}`),
      ].join('\n'),
    );
    this.name = 'EnvironmentConfigurationError';
    this.issues = Object.freeze([...issues]);
  }
}

function readOptionalValue(source: EnvironmentSource, variable: string): string | undefined {
  const value = source[variable]?.trim();
  return value === '' ? undefined : value;
}

function readRequiredFirebaseValues(
  source: EnvironmentSource,
  issues: string[],
): Record<RequiredFirebaseVariable, string> {
  const values = {} as Record<RequiredFirebaseVariable, string>;

  for (const variable of REQUIRED_FIREBASE_VARIABLES) {
    const value = readOptionalValue(source, variable);

    if (value === undefined) {
      issues.push(`${variable} não foi definida.`);
      continue;
    }

    values[variable] = value;
  }

  return values;
}

export function parseBooleanEnvironmentValue(
  value: string | undefined,
  variable: string,
  defaultValue: boolean,
): boolean {
  const normalizedValue = value?.trim().toLowerCase();

  if (normalizedValue === undefined || normalizedValue === '') {
    return defaultValue;
  }

  if (normalizedValue === 'true') {
    return true;
  }

  if (normalizedValue === 'false') {
    return false;
  }

  throw new EnvironmentConfigurationError([`${variable} deve ser "true" ou "false".`]);
}

function parsePort(
  value: string | undefined,
  variable: string,
  defaultValue: number,
  issues: string[],
): number {
  const normalizedValue = value?.trim();

  if (normalizedValue === undefined || normalizedValue === '') {
    return defaultValue;
  }

  if (!/^\d+$/.test(normalizedValue)) {
    issues.push(`${variable} deve ser uma porta inteira entre 1 e 65535.`);
    return defaultValue;
  }

  const port = Number(normalizedValue);

  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    issues.push(`${variable} deve ser uma porta inteira entre 1 e 65535.`);
    return defaultValue;
  }

  return port;
}

function parseEmulatorHost(value: string | undefined, issues: string[]): string {
  const host = value?.trim() || DEFAULT_EMULATOR_HOST;

  if (host.includes('://') || host.includes('/')) {
    issues.push(
      'VITE_FIREBASE_EMULATOR_HOST deve conter somente o host, sem protocolo, caminho ou porta.',
    );
    return DEFAULT_EMULATOR_HOST;
  }

  return host;
}

export function parseAppEnvironment(source: EnvironmentSource): AppEnvironment {
  const issues: string[] = [];
  const firebaseValues = readRequiredFirebaseValues(source, issues);

  let emulatorsEnabled = false;
  try {
    emulatorsEnabled = parseBooleanEnvironmentValue(
      source.VITE_USE_FIREBASE_EMULATORS,
      'VITE_USE_FIREBASE_EMULATORS',
      false,
    );
  } catch (error: unknown) {
    if (error instanceof EnvironmentConfigurationError) {
      issues.push(...error.issues);
    } else {
      throw new EnvironmentConfigurationError([
        'Não foi possível interpretar VITE_USE_FIREBASE_EMULATORS.',
      ]);
    }
  }

  const emulatorHost = parseEmulatorHost(source.VITE_FIREBASE_EMULATOR_HOST, issues);
  const authEmulatorPort = parsePort(
    source.VITE_FIREBASE_AUTH_EMULATOR_PORT,
    'VITE_FIREBASE_AUTH_EMULATOR_PORT',
    DEFAULT_AUTH_EMULATOR_PORT,
    issues,
  );
  const firestoreEmulatorPort = parsePort(
    source.VITE_FIRESTORE_EMULATOR_PORT,
    'VITE_FIRESTORE_EMULATOR_PORT',
    DEFAULT_FIRESTORE_EMULATOR_PORT,
    issues,
  );

  if (issues.length > 0) {
    throw new EnvironmentConfigurationError(issues);
  }

  return Object.freeze({
    firebase: Object.freeze({
      apiKey: firebaseValues.VITE_FIREBASE_API_KEY,
      authDomain: firebaseValues.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: firebaseValues.VITE_FIREBASE_PROJECT_ID,
      storageBucket: firebaseValues.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: firebaseValues.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: firebaseValues.VITE_FIREBASE_APP_ID,
    }),
    firebaseEmulators: Object.freeze({
      enabled: emulatorsEnabled,
      host: emulatorHost,
      authPort: authEmulatorPort,
      firestorePort: firestoreEmulatorPort,
    }),
  });
}

function readViteEnvironment(): EnvironmentSource {
  return {
    VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
    VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    VITE_FIREBASE_MESSAGING_SENDER_ID: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
    VITE_USE_FIREBASE_EMULATORS: import.meta.env.VITE_USE_FIREBASE_EMULATORS,
    VITE_FIREBASE_EMULATOR_HOST: import.meta.env.VITE_FIREBASE_EMULATOR_HOST,
    VITE_FIREBASE_AUTH_EMULATOR_PORT: import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_PORT,
    VITE_FIRESTORE_EMULATOR_PORT: import.meta.env.VITE_FIRESTORE_EMULATOR_PORT,
  };
}

let cachedEnvironment: AppEnvironment | undefined;

export function getAppEnvironment(): AppEnvironment {
  cachedEnvironment ??= parseAppEnvironment(readViteEnvironment());
  return cachedEnvironment;
}
