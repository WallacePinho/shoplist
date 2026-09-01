import { SharingError } from './sharingErrors';

const INVITATION_TOKEN_BYTES = 32;
const INVITATION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function webCrypto(): Crypto {
  if (globalThis.crypto?.getRandomValues === undefined || globalThis.crypto.subtle === undefined) {
    throw new Error('Web Crypto não está disponível neste ambiente.');
  }
  return globalThis.crypto;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return globalThis.btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/u, '');
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function isInvitationToken(value: string): boolean {
  return INVITATION_TOKEN_PATTERN.test(value);
}

/** Generates 256 random bits. The returned token must never be persisted. */
export function generateInvitationToken(): string {
  const bytes = new Uint8Array(INVITATION_TOKEN_BYTES);
  webCrypto().getRandomValues(bytes);
  return bytesToBase64Url(bytes);
}

export async function hashInvitationToken(token: string): Promise<string> {
  if (!isInvitationToken(token)) throw new SharingError('invalid_token');
  const digest = await webCrypto().subtle.digest('SHA-256', new TextEncoder().encode(token));
  return bytesToHex(new Uint8Array(digest));
}

export function buildInvitationUrl(applicationOrigin: string, token: string): string {
  if (!isInvitationToken(token)) throw new SharingError('invalid_token');
  const url = new URL(`/invite/${encodeURIComponent(token)}`, applicationOrigin);
  url.search = '';
  url.hash = '';
  return url.toString();
}

export interface InvitationBrowserAddress {
  readonly pathname: string;
  readonly search: string;
}

export interface InvitationBrowserHistory {
  readonly state: unknown;
  replaceState(data: unknown, unused: string, url?: string | URL | null): void;
}

export interface ConsumedInvitationToken {
  readonly tokenHash: string;
}

function tokenFromPath(pathname: string): { token: string; cleanPath: string } | null {
  const match = /^(.*\/invite)\/([^/]+)\/?$/u.exec(pathname);
  if (match === null) return null;
  const cleanPath = match[1];
  const encodedToken = match[2];
  if (cleanPath === undefined || encodedToken === undefined) return null;
  try {
    return { token: decodeURIComponent(encodedToken), cleanPath };
  } catch {
    throw new SharingError('invalid_token');
  }
}

/**
 * Captures and hashes a route token, then removes it with replaceState so it is
 * absent from history. The global no-referrer policy protects the short hashing
 * window and navigation performed before React mounts.
 */
export async function consumeInvitationTokenFromAddress(
  address: InvitationBrowserAddress = globalThis.location,
  history: InvitationBrowserHistory = globalThis.history,
): Promise<ConsumedInvitationToken> {
  const captured = tokenFromPath(address.pathname);
  if (captured === null) throw new SharingError('invalid_token');
  try {
    return { tokenHash: await hashInvitationToken(captured.token) };
  } finally {
    history.replaceState(history.state, '', `${captured.cleanPath}${address.search}`);
  }
}
