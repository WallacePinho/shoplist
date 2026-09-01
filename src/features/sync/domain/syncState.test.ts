import { deriveSyncView } from './syncState';

const base = {
  connectivity: 'online' as const,
  sources: [],
  hasServerConfirmation: true,
  retrying: false,
  error: null,
};

describe('deriveSyncView', () => {
  it('does not infer offline from a cache snapshot', () => {
    expect(
      deriveSyncView({
        ...base,
        sources: [{ fromCache: true, hasPendingWrites: false }],
      }),
    ).toMatchObject({ state: 'syncing', hasCachedData: true });
  });

  it('requires a server confirmation before claiming synced', () => {
    expect(deriveSyncView({ ...base, hasServerConfirmation: false }).state).toBe('syncing');
    expect(
      deriveSyncView({
        ...base,
        sources: [{ fromCache: false, hasPendingWrites: false }],
      }).state,
    ).toBe('synced');
  });

  it('prioritizes real connectivity loss and keeps pending-write context', () => {
    expect(
      deriveSyncView({
        ...base,
        connectivity: 'offline',
        sources: [{ fromCache: true, hasPendingWrites: true }],
      }),
    ).toMatchObject({ state: 'offline', hasPendingWrites: true });
  });

  it('surfaces rejected writes separately from connectivity', () => {
    expect(deriveSyncView({ ...base, error: new Error('permission-denied') }).state).toBe('error');
  });
});
