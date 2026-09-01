import { describe, expect, it } from 'vitest';

import type { DomainTimestamp } from '../types';
import { formatDatePtBr, formatDateTimePtBr, isExpired, toDate } from './date';

function timestampFrom(date: Date): DomainTimestamp {
  return {
    seconds: Math.floor(date.getTime() / 1_000),
    nanoseconds: 0,
    toDate: () => new Date(date),
    toMillis: () => date.getTime(),
  };
}

describe('date helpers', () => {
  const date = new Date('2026-08-15T14:30:00.000Z');

  it('formats native dates and timestamp-compatible values in pt-BR', () => {
    expect(formatDatePtBr(date, { timeZone: 'UTC' })).toBe('15 ago. 2026');
    expect(formatDatePtBr(timestampFrom(date), { timeZone: 'UTC' })).toBe('15 ago. 2026');
    expect(formatDateTimePtBr(date, { timeZone: 'UTC' })).toBe('15 ago. 2026, 14:30');
  });

  it('clones Date values instead of returning a mutable reference', () => {
    expect(toDate(date)).not.toBe(date);
    expect(toDate(date)).toEqual(date);
  });

  it('checks invitation expiration at the exact boundary', () => {
    expect(isExpired(date, date)).toBe(true);
    expect(isExpired(date, new Date('2026-08-15T14:29:59.000Z'))).toBe(false);
  });
});
