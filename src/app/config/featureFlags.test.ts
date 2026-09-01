import { describe, expect, it } from 'vitest';

import { createFeatureFlags } from './featureFlags';

describe('createFeatureFlags', () => {
  it('keeps phone authentication disabled and activity enabled by default', () => {
    expect(createFeatureFlags({})).toEqual({
      phoneAuthEnabled: false,
      activityFeedEnabled: true,
    });
  });

  it('parses explicit feature flag values', () => {
    expect(
      createFeatureFlags({
        VITE_PHONE_AUTH_ENABLED: 'true',
        VITE_ACTIVITY_FEED_ENABLED: 'false',
      }),
    ).toEqual({
      phoneAuthEnabled: true,
      activityFeedEnabled: false,
    });
  });
});
