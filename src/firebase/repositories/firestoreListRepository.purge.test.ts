import { describe, expect, it, vi } from 'vitest';

import {
  FirestoreListConsistencyError,
  purgePurchaseSessionsPaginated,
  type PurchaseSessionPurgeEntry,
  type PurchaseSessionPurgeOperations,
} from './firestoreListRepository';

describe('purgePurchaseSessionsPaginated', () => {
  it('deletes every record page before its parent sessions and reports exact totals', async () => {
    let sessions: PurchaseSessionPurgeEntry[] = [
      { id: 'session-a', status: 'completed' },
      { id: 'session-b', status: 'cancelled' },
    ];
    const recordPages = new Map<string, number[]>([
      ['session-a', [100, 2, 0]],
      ['session-b', [1, 0]],
    ]);
    const order: string[] = [];
    const operations: PurchaseSessionPurgeOperations = {
      loadSessionPage: vi.fn(() => Promise.resolve(sessions)),
      deleteRecordPage: vi.fn((sessionId: string) => {
        order.push(`records:${sessionId}`);
        return Promise.resolve(recordPages.get(sessionId)?.shift() ?? 0);
      }),
      deleteSessionPage: vi.fn((sessionIds: readonly string[]) => {
        order.push(`sessions:${sessionIds.join(',')}`);
        sessions = sessions.filter((session) => !sessionIds.includes(session.id));
        return Promise.resolve();
      }),
    };
    const progress: string[] = [];

    await expect(
      purgePurchaseSessionsPaginated(operations, (phase, count) => {
        progress.push(`${phase}:${count}`);
      }),
    ).resolves.toBe(105);

    expect(order).toEqual([
      'records:session-a',
      'records:session-a',
      'records:session-a',
      'records:session-b',
      'records:session-b',
      'sessions:session-a,session-b',
    ]);
    expect(progress).toEqual([
      'purchase_session_records:100',
      'purchase_session_records:102',
      'purchase_session_records:103',
      'purchase_sessions:105',
    ]);
  });

  it('resumes idempotently after records were removed but the parent session remained', async () => {
    let recordsRemain = true;
    let sessionRemains = true;
    let interrupt = true;
    const operations: PurchaseSessionPurgeOperations = {
      loadSessionPage: () =>
        Promise.resolve(sessionRemains ? [{ id: 'session-a', status: 'completed' as const }] : []),
      deleteRecordPage: () => {
        if (recordsRemain) {
          recordsRemain = false;
          return Promise.resolve(3);
        }
        if (interrupt) {
          interrupt = false;
          return Promise.reject(new Error('connection-lost'));
        }
        return Promise.resolve(0);
      },
      deleteSessionPage: () => {
        sessionRemains = false;
        return Promise.resolve();
      },
    };

    await expect(purgePurchaseSessionsPaginated(operations)).rejects.toThrow('connection-lost');
    await expect(purgePurchaseSessionsPaginated(operations)).resolves.toBe(1);
    expect(recordsRemain).toBe(false);
    expect(sessionRemains).toBe(false);
  });

  it('refuses to delete records or parents from a non-finalized session', async () => {
    const operations: PurchaseSessionPurgeOperations = {
      loadSessionPage: () => Promise.resolve([{ id: 'session-a', status: 'active' }]),
      deleteRecordPage: vi.fn(() => Promise.resolve(0)),
      deleteSessionPage: vi.fn(() => Promise.resolve()),
    };

    await expect(purgePurchaseSessionsPaginated(operations)).rejects.toBeInstanceOf(
      FirestoreListConsistencyError,
    );
    expect(operations.deleteRecordPage).not.toHaveBeenCalled();
    expect(operations.deleteSessionPage).not.toHaveBeenCalled();
  });
});
