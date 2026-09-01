import type { UserPreferences, UserProfile } from '@/shared/types';

export interface CreateUserProfileInput {
  uid: string;
  displayName: string;
  email: string | null;
  emailNormalized: string | null;
  phoneNumber: string | null;
  photoURL: string | null;
}

export interface UpdateUserProfileInput {
  displayName: string;
}

export interface UserProfileObserver {
  next(profile: UserProfile | null): void;
  error(error: unknown): void;
}

/**
 * Persistence boundary for the authenticated user's private profile.
 *
 * Implementations must make `ensureProfile` idempotent: an existing profile's
 * preferences and audit timestamps must never be reset by a later login.
 */
export interface UserProfileRepository {
  ensureProfile(input: CreateUserProfileInput): Promise<void>;
  get(uid: string): Promise<UserProfile | null>;
  subscribe(uid: string, observer: UserProfileObserver): () => void;
  updateProfile(uid: string, input: UpdateUserProfileInput): Promise<void>;
  updatePreferences(uid: string, preferences: Partial<UserPreferences>): Promise<void>;
}
