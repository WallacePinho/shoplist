import { describe, expect, it } from 'vitest';

import type { DomainTimestamp } from '@/shared/types';

import { filterAndSortLists, type ListSummary } from './listFilters';

function timestamp(milliseconds: number): DomainTimestamp {
  return {
    seconds: Math.floor(milliseconds / 1_000),
    nanoseconds: 0,
    toDate: () => new Date(milliseconds),
    toMillis: () => milliseconds,
  };
}

function list(id: string, overrides: Partial<ListSummary> = {}): ListSummary {
  const time = timestamp(1_700_000_000_000);
  return {
    id,
    name: id,
    normalizedName: id,
    type: 'generic',
    ownerUid: 'user-a',
    currentUserRole: 'owner',
    status: 'active',
    sortMode: 'created_at',
    createdBy: 'user-a',
    updatedBy: 'user-a',
    createdAt: time,
    updatedAt: time,
    deletedAt: null,
    ...overrides,
  };
}

describe('filterAndSortLists', () => {
  it('separates owned and shared lists without relying on a duplicated ACL', () => {
    const owned = list('owned');
    const shared = list('shared', { ownerUid: 'user-b', currentUserRole: 'editor' });

    expect(
      filterAndSortLists([owned, shared], 'user-a', {
        scope: 'owned',
        status: 'current',
        order: 'name_asc',
      }).map(({ id }) => id),
    ).toEqual(['owned']);
    expect(
      filterAndSortLists([owned, shared], 'user-a', {
        scope: 'shared',
        status: 'current',
        order: 'name_asc',
      }).map(({ id }) => id),
    ).toEqual(['shared']);
  });

  it('excludes archived and deleted lists from the current home', () => {
    const active = list('active');
    const completed = list('completed', { status: 'completed' });
    const archived = list('archived', { status: 'archived' });
    const deleted = list('deleted', { deletedAt: timestamp(1_700_000_001_000) });

    expect(
      filterAndSortLists([active, completed, archived, deleted], 'user-a', {
        scope: 'all',
        status: 'current',
        order: 'name_asc',
      }).map(({ id }) => id),
    ).toEqual(['active', 'completed']);
  });

  it('searches normalized names, descriptions and category snapshots', () => {
    const lists = [
      list('groceries', { name: 'Pão de Açúcar', normalizedName: 'pao de acucar' }),
      list('home', { description: 'Reforma do banheiro' }),
      list('gift', { categoryNameSnapshot: 'Família' }),
    ];

    const filter = (query: string) =>
      filterAndSortLists(lists, 'user-a', {
        scope: 'all',
        status: 'all',
        order: 'name_asc',
        query,
      }).map(({ id }) => id);

    expect(filter('pao')).toEqual(['groceries']);
    expect(filter('BANHEIRO')).toEqual(['home']);
    expect(filter('familia')).toEqual(['gift']);
  });

  it('sorts by localized name or timestamps', () => {
    const older = list('older', {
      name: 'Zebra',
      updatedAt: timestamp(1_000),
      createdAt: timestamp(3_000),
    });
    const newer = list('newer', {
      name: 'Árvore',
      updatedAt: timestamp(4_000),
      createdAt: timestamp(2_000),
    });

    expect(
      filterAndSortLists([older, newer], 'user-a', {
        scope: 'all',
        status: 'all',
        order: 'name_asc',
      }).map(({ id }) => id),
    ).toEqual(['newer', 'older']);
    expect(
      filterAndSortLists([older, newer], 'user-a', {
        scope: 'all',
        status: 'all',
        order: 'updated_desc',
      }).map(({ id }) => id),
    ).toEqual(['newer', 'older']);
    expect(
      filterAndSortLists([older, newer], 'user-a', {
        scope: 'all',
        status: 'all',
        order: 'created_desc',
      }).map(({ id }) => id),
    ).toEqual(['older', 'newer']);
  });
});
