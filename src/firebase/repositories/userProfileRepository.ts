import {
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  updateDoc,
  type DocumentData,
  type Firestore,
} from 'firebase/firestore';
import { z } from 'zod';

import type {
  CreateUserProfileInput,
  UpdateUserProfileInput,
  UserProfileObserver,
  UserProfileRepository,
} from '@/features/profile/data/UserProfileRepository';
import type { UserPreferences, UserProfile } from '@/shared/types';
import { nameSchema, normalizedEmailSchema } from '@/shared/validation';

import { userProfileConverter } from '../converters';
import { firestorePaths } from './paths';

const nullableEmailSchema = z.string().trim().email().nullable();
const nullablePhoneSchema = z.string().trim().min(8).max(32).nullable();
const nullablePhotoUrlSchema = z.string().trim().url().nullable();

const defaultPreferences: UserPreferences = {
  theme: 'system',
  completedItemsBehavior: 'move_to_bottom',
};

function isPermissionDenied(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false;
  const code = String(error.code)
    .replace(/^firebase:/, '')
    .replace(/^firestore\//, '');
  return code === 'permission-denied';
}

interface ProfileIdentity {
  readonly displayName: string;
  readonly email: string | null;
  readonly emailNormalized: string | null;
  readonly phoneNumber: string | null;
  readonly photoURL: string | null;
}

function parseIdentity(input: CreateUserProfileInput): ProfileIdentity {
  const email = nullableEmailSchema.parse(input.email);
  const emailNormalized =
    input.emailNormalized === null ? null : normalizedEmailSchema.parse(input.emailNormalized);

  if ((email === null) !== (emailNormalized === null)) {
    throw new Error('E-mail e e-mail normalizado devem ser informados juntos.');
  }

  if (email !== null && normalizedEmailSchema.parse(email) !== emailNormalized) {
    throw new Error('O e-mail normalizado não corresponde ao e-mail do perfil.');
  }

  return {
    displayName: nameSchema.parse(input.displayName),
    email,
    emailNormalized,
    phoneNumber: nullablePhoneSchema.parse(input.phoneNumber),
    photoURL: nullablePhotoUrlSchema.parse(input.photoURL),
  };
}

function sameIdentity(profile: UserProfile, identity: ProfileIdentity): boolean {
  return (
    profile.displayName === identity.displayName &&
    profile.email === identity.email &&
    profile.emailNormalized === identity.emailNormalized &&
    (profile.phoneNumber ?? null) === identity.phoneNumber &&
    (profile.photoURL ?? null) === identity.photoURL
  );
}

export class FirestoreUserProfileRepository implements UserProfileRepository {
  constructor(private readonly firestore: Firestore) {}

  async ensureProfile(input: CreateUserProfileInput): Promise<void> {
    const identity = parseIdentity(input);
    const rawReference = doc(this.firestore, firestorePaths.user(input.uid));
    const convertedReference = rawReference.withConverter(userProfileConverter);

    try {
      await runTransaction(this.firestore, async (transaction) => {
        const snapshot = await transaction.get(convertedReference);

        if (!snapshot.exists()) {
          transaction.set(rawReference, {
            uid: input.uid,
            ...identity,
            preferences: defaultPreferences,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          return;
        }

        if (sameIdentity(snapshot.data(), identity)) return;

        transaction.update(rawReference, {
          ...identity,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (error: unknown) {
      if (isPermissionDenied(error)) {
        const lock = await getDocFromServer(
          doc(this.firestore, firestorePaths.accountDeletionLock(input.uid)),
        );
        if (
          lock.exists() &&
          lock.data().uid === input.uid &&
          ['preflight', 'deleting'].includes(String(lock.data().state))
        ) {
          // A preflight interrupted by the network or a credential deletion
          // failure must remain retryable. Never recreate/update the profile
          // while either account-deletion lock state is active.
          return;
        }
      }
      throw error;
    }
  }

  async get(uid: string): Promise<UserProfile | null> {
    const reference = doc(this.firestore, firestorePaths.user(uid)).withConverter(
      userProfileConverter,
    );
    const snapshot = await getDoc(reference);
    return snapshot.exists() ? snapshot.data() : null;
  }

  subscribe(uid: string, observer: UserProfileObserver): () => void {
    const reference = doc(this.firestore, firestorePaths.user(uid)).withConverter(
      userProfileConverter,
    );
    return onSnapshot(
      reference,
      (snapshot) => {
        observer.next(snapshot.exists() ? snapshot.data() : null);
      },
      (error) => observer.error(error),
    );
  }

  async updateProfile(uid: string, input: UpdateUserProfileInput): Promise<void> {
    const reference = doc(this.firestore, firestorePaths.user(uid));
    await updateDoc(reference, {
      displayName: nameSchema.parse(input.displayName),
      updatedAt: serverTimestamp(),
    });
  }

  async updatePreferences(uid: string, preferences: Partial<UserPreferences>): Promise<void> {
    const parsed = z
      .object({
        theme: z.enum(['light', 'dark', 'system']).optional(),
        completedItemsBehavior: z.enum(['move_to_bottom', 'keep_position', 'collapse']).optional(),
        defaultSortMode: z
          .enum(['category', 'alphabetical', 'created_at', 'priority', 'manual'])
          .optional(),
      })
      .strict()
      .parse(preferences);

    const update: DocumentData = { updatedAt: serverTimestamp() };
    if (parsed.theme !== undefined) update['preferences.theme'] = parsed.theme;
    if (parsed.completedItemsBehavior !== undefined) {
      update['preferences.completedItemsBehavior'] = parsed.completedItemsBehavior;
    }
    if (parsed.defaultSortMode !== undefined) {
      update['preferences.defaultSortMode'] = parsed.defaultSortMode;
    }

    await updateDoc(doc(this.firestore, firestorePaths.user(uid)), update);
  }
}
