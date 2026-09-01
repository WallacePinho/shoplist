import { parseBooleanEnvironmentValue, type EnvironmentSource } from './env';

export interface FeatureFlags {
  readonly phoneAuthEnabled: boolean;
  readonly activityFeedEnabled: boolean;
}

export function createFeatureFlags(source: EnvironmentSource): FeatureFlags {
  return Object.freeze({
    phoneAuthEnabled: parseBooleanEnvironmentValue(
      source.VITE_PHONE_AUTH_ENABLED,
      'VITE_PHONE_AUTH_ENABLED',
      false,
    ),
    activityFeedEnabled: parseBooleanEnvironmentValue(
      source.VITE_ACTIVITY_FEED_ENABLED,
      'VITE_ACTIVITY_FEED_ENABLED',
      true,
    ),
  });
}

export const featureFlags = createFeatureFlags({
  VITE_PHONE_AUTH_ENABLED: import.meta.env.VITE_PHONE_AUTH_ENABLED,
  VITE_ACTIVITY_FEED_ENABLED: import.meta.env.VITE_ACTIVITY_FEED_ENABLED,
});
