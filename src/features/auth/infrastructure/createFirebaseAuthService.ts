import type { Auth } from 'firebase/auth';

import { featureFlags, type FeatureFlags } from '@/app/config/featureFlags';
import type { UserProfileRepository } from '@/features/profile/data';

import { AuthService } from '../services';
import { FirebaseAuthGateway } from './FirebaseAuthGateway';

export function createFirebaseAuthService(
  auth: Auth,
  profileRepository: UserProfileRepository,
  flags: Pick<FeatureFlags, 'phoneAuthEnabled'> = featureFlags,
): AuthService {
  return new AuthService(new FirebaseAuthGateway(auth), profileRepository, {
    phoneAuthEnabled: flags.phoneAuthEnabled,
  });
}
