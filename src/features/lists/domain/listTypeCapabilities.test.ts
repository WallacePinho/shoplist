import { describe, expect, it } from 'vitest';

import { LIST_TYPES } from '../../../shared/types';
import {
  getListTypeCapabilities,
  isSortModeAvailable,
  listTypeCapabilities,
  supportsListCapability,
} from './listTypeCapabilities';

describe('list type capabilities', () => {
  it('has an explicit configuration for every list type', () => {
    expect(Object.keys(listTypeCapabilities).sort()).toEqual([...LIST_TYPES].sort());
  });

  it('limits purchase sessions to shopping lists', () => {
    for (const listType of LIST_TYPES) {
      expect(supportsListCapability(listType, 'supportsPurchaseSessions')).toBe(
        listType === 'shopping',
      );
    }
  });

  it('enables target person and wishlist status only where semantic', () => {
    expect(supportsListCapability('gift', 'supportsTargetPerson')).toBe(true);
    expect(supportsListCapability('wishlist', 'supportsWishlistStatus')).toBe(true);
    expect(supportsListCapability('shopping', 'supportsTargetPerson')).toBe(false);
  });

  it('exposes defaults and allowed sorting centrally', () => {
    expect(getListTypeCapabilities('shopping').defaultSortMode).toBe('category');
    expect(getListTypeCapabilities('wishlist').defaultSortMode).toBe('priority');
    expect(isSortModeAvailable('gift', 'manual')).toBe(true);
  });
});
