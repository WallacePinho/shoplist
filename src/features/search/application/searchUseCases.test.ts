import type { SearchService } from './searchService';
import {
  continueGlobalSearch,
  parseSearchPageSize,
  prepareSearchQuery,
  startGlobalSearch,
} from './searchUseCases';

function serviceStub(): SearchService {
  return {
    search: vi.fn(() => Promise.reject(new Error('not used'))),
    continueSearch: vi.fn(() => Promise.reject(new Error('not used'))),
  };
}

describe('search use cases', () => {
  it('normalizes accents, case and whitespace and chooses a selective prefix', () => {
    expect(prepareSearchQuery('  PÃO   de AçÚCAR ')).toEqual({
      normalizedQuery: 'pao de acucar',
      tokens: ['pao', 'de', 'acucar'],
      primaryPrefix: 'acucar',
    });
  });

  it('rejects broad or oversized requests before touching a repository', () => {
    const search = vi.fn<SearchService['search']>(() => Promise.reject(new Error('not used')));
    const service = { ...serviceStub(), search };
    expect(() => prepareSearchQuery('a')).toThrow(/entre 2 e 120/);
    expect(() => parseSearchPageSize(21)).toThrow(/entre 1 e 20/);
    expect(() =>
      startGlobalSearch(service, { actorUid: 'user-a', query: 'a', pageSize: 8 }),
    ).toThrow();
    expect(search).not.toHaveBeenCalled();
  });

  it('delegates initial and continued pages through the replaceable service boundary', async () => {
    const emptyPage = {
      query: 'pao',
      lists: { results: [], nextCursor: null, fromCache: false, hasPendingWrites: false },
      catalog: { results: [], nextCursor: null, fromCache: false, hasPendingWrites: false },
      history: { results: [], nextCursor: null, fromCache: false, hasPendingWrites: false },
      fromCache: false,
      hasPendingWrites: false,
    } as const;
    const continuedPage = { section: 'catalog', page: emptyPage.catalog } as const;
    const search = vi.fn<SearchService['search']>(() => Promise.resolve(emptyPage));
    const continueSearch = vi.fn<SearchService['continueSearch']>(() =>
      Promise.resolve(continuedPage),
    );
    const service: SearchService = { search, continueSearch };
    const catalogCursor = {
      queryKey: 'pao',
      source: 'global',
      normalizedName: null,
      documentId: null,
    } as const;

    await expect(
      startGlobalSearch(service, { actorUid: 'user-a', query: 'PÃO', pageSize: 8 }),
    ).resolves.toBe(emptyPage);
    await expect(
      continueGlobalSearch(service, {
        actorUid: 'user-a',
        query: 'pao',
        pageSize: 8,
        continuation: { section: 'catalog', cursor: catalogCursor },
      }),
    ).resolves.toBe(continuedPage);
    expect(search).toHaveBeenCalledTimes(1);
    expect(continueSearch).toHaveBeenCalledTimes(1);
  });
});
