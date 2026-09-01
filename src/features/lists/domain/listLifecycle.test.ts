import { describe, expect, it } from 'vitest';

import type { DomainTimestamp } from '@/shared/types';

import {
  InvalidListTransitionError,
  assertListStatusTransition,
  canTransitionListStatus,
  getTrashDaysRemaining,
  getTrashExpirationDate,
} from './listLifecycle';

function timestamp(value: string): DomainTimestamp {
  const date = new Date(value);
  return {
    seconds: Math.floor(date.getTime() / 1_000),
    nanoseconds: 0,
    toDate: () => new Date(date),
    toMillis: () => date.getTime(),
  };
}

describe('list lifecycle', () => {
  it('keeps completed, archived and deleted as separate lifecycle concepts', () => {
    expect(canTransitionListStatus('active', 'completed')).toBe(true);
    expect(canTransitionListStatus('completed', 'archived')).toBe(true);
    expect(canTransitionListStatus('archived', 'active')).toBe(true);
    expect(() =>
      assertListStatusTransition(
        { status: 'archived', deletedAt: timestamp('2026-08-15T12:00:00Z') },
        'active',
      ),
    ).toThrow(InvalidListTransitionError);
  });

  it('calculates the seven-day trash retention without negative values', () => {
    const deletedAt = timestamp('2026-08-15T12:00:00Z');
    expect(getTrashExpirationDate(deletedAt).toISOString()).toBe('2026-08-22T12:00:00.000Z');
    expect(getTrashDaysRemaining(deletedAt, new Date('2026-08-20T11:59:59Z'))).toBe(3);
    expect(getTrashDaysRemaining(deletedAt, new Date('2026-08-23T00:00:00Z'))).toBe(0);
  });
});
