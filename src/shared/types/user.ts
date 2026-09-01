import type { DomainTimestamp } from './common';
import type { CompletedItemsBehavior, SortMode } from './list';

export const THEME_PREFERENCES = ['light', 'dark', 'system'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

export interface UserPreferences {
  theme: ThemePreference;
  completedItemsBehavior: CompletedItemsBehavior;
  defaultSortMode?: SortMode;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string | null;
  /** Lowercase and trimmed; kept separately from the display/login value. */
  emailNormalized: string | null;
  phoneNumber?: string | null;
  photoURL?: string | null;
  preferences: UserPreferences;
  createdAt: DomainTimestamp;
  updatedAt: DomainTimestamp;
}
