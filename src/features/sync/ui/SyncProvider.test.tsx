import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Firestore } from 'firebase/firestore';

import { UiProvider } from '@/app/providers';

import { SyncProvider } from './SyncProvider';
import { SyncStatus } from './SyncStatus';
import { useSync } from './SyncContext';
import { useSyncSource } from './useSyncSource';

function Source({ fromCache, pending }: { fromCache: boolean; pending: boolean }) {
  useSyncSource('test-source', { fromCache, hasPendingWrites: pending });
  return null;
}

function EndSessionButton({
  beforeTerminate,
  discardPendingWrites,
  onResult,
  requireOnline,
  signOut,
}: {
  beforeTerminate?: () => Promise<void>;
  discardPendingWrites: boolean;
  onResult: (result: string) => void;
  requireOnline?: boolean;
  signOut: () => Promise<void>;
}) {
  const sync = useSync();
  return (
    <button
      onClick={() => {
        void sync
          .endSession({ beforeTerminate, discardPendingWrites, requireOnline, signOut })
          .then(onResult);
      }}
      type="button"
    >
      Encerrar
    </button>
  );
}

function renderStatus(
  fromCache = false,
  pending = false,
  drainPendingWrites?: () => Promise<void>,
) {
  return render(
    <UiProvider>
      <SyncProvider drainPendingWrites={drainPendingWrites} firestore={{} as Firestore}>
        <SyncStatus />
        <Source fromCache={fromCache} pending={pending} />
      </SyncProvider>
    </UiProvider>,
  );
}

describe('SyncProvider', () => {
  afterEach(() => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  });

  it('claims synchronized only after an active source confirms the server', async () => {
    renderStatus();

    expect(await screen.findByText('Sincronizado')).toBeInTheDocument();
    expect(
      screen.getByText('Os dados visíveis foram confirmados pelo servidor.'),
    ).toBeInTheDocument();
  });

  it('shows cached data as syncing instead of offline', async () => {
    renderStatus(true);

    expect(await screen.findByText('Sincronizando')).toBeInTheDocument();
    expect(screen.queryByText('Offline')).not.toBeInTheDocument();
    expect(screen.getByText(/Dados em cache/)).toBeInTheDocument();
  });

  it('reacts to a real browser offline signal and keeps pending-write context', async () => {
    const view = renderStatus(false, true, () => Promise.resolve());
    act(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
      globalThis.dispatchEvent(new Event('offline'));
    });

    expect(await screen.findByText('Offline')).toBeInTheDocument();
    expect(screen.getByText(/Alterações aguardam conexão/)).toBeInTheDocument();
    view.unmount();
  });

  it('keeps a detached pending write visible until Firestore drains it', async () => {
    let finishDrain: (() => void) | undefined;
    const drain = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishDrain = resolve;
        }),
    );
    const view = render(
      <UiProvider>
        <SyncProvider drainPendingWrites={drain} firestore={{} as Firestore}>
          <SyncStatus />
          <Source fromCache={false} pending />
        </SyncProvider>
      </UiProvider>,
    );
    expect(await screen.findByText(/Alterações locais aguardam/)).toBeInTheDocument();

    view.rerender(
      <UiProvider>
        <SyncProvider drainPendingWrites={drain} firestore={{} as Firestore}>
          <SyncStatus />
        </SyncProvider>
      </UiProvider>,
    );
    expect(drain).toHaveBeenCalledOnce();
    expect(screen.getByText(/Alterações locais aguardam/)).toBeInTheDocument();

    await act(() => {
      finishDrain?.();
      return Promise.resolve();
    });
    expect(await screen.findByText('Sincronizado')).toBeInTheDocument();
  });

  it('drains writes, clears persistent data and reloads before another identity', async () => {
    const calls: string[] = [];
    const onResult = vi.fn();
    render(
      <UiProvider>
        <SyncProvider
          clearPersistentCache={() => {
            calls.push('clear');
            return Promise.resolve();
          }}
          drainPendingWrites={() => {
            calls.push('drain');
            return Promise.resolve();
          }}
          firestore={{} as Firestore}
          reloadApplication={() => calls.push('reload')}
          terminateFirestore={() => {
            calls.push('terminate');
            return Promise.resolve();
          }}
        >
          <Source fromCache={false} pending />
          <EndSessionButton
            discardPendingWrites={false}
            onResult={onResult}
            signOut={() => {
              calls.push('sign-out');
              return Promise.resolve();
            }}
          />
        </SyncProvider>
      </UiProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Encerrar' }));

    await waitFor(() => expect(onResult).toHaveBeenCalledWith('completed'));
    expect(calls).toEqual(['drain', 'terminate', 'clear', 'sign-out', 'reload']);
  });

  it('requires explicit consent instead of silently losing pending offline writes', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const onResult = vi.fn();
    const drain = vi.fn(() => Promise.resolve());
    const terminateFirestore = vi.fn(() => Promise.resolve());
    const signOut = vi.fn(() => Promise.resolve());
    render(
      <UiProvider>
        <SyncProvider
          drainPendingWrites={drain}
          firestore={{} as Firestore}
          reloadApplication={vi.fn()}
          terminateFirestore={terminateFirestore}
        >
          <Source fromCache={false} pending />
          <EndSessionButton discardPendingWrites={false} onResult={onResult} signOut={signOut} />
        </SyncProvider>
      </UiProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Encerrar' }));

    await waitFor(() => expect(onResult).toHaveBeenCalledWith('discard-confirmation-required'));
    expect(drain).not.toHaveBeenCalled();
    expect(terminateFirestore).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('runs destructive cleanup between two drains and cache termination', async () => {
    const calls: string[] = [];
    const onResult = vi.fn();
    render(
      <UiProvider>
        <SyncProvider
          clearPersistentCache={() => {
            calls.push('clear');
            return Promise.resolve();
          }}
          drainPendingWrites={() => {
            calls.push('drain');
            return Promise.resolve();
          }}
          firestore={{} as Firestore}
          reloadApplication={() => calls.push('reload')}
          terminateFirestore={() => {
            calls.push('terminate');
            return Promise.resolve();
          }}
        >
          <EndSessionButton
            beforeTerminate={() => {
              calls.push('delete-data');
              return Promise.resolve();
            }}
            discardPendingWrites={false}
            onResult={onResult}
            requireOnline
            signOut={() => {
              calls.push('delete-auth');
              return Promise.resolve();
            }}
          />
        </SyncProvider>
      </UiProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Encerrar' }));

    await waitFor(() => expect(onResult).toHaveBeenCalledWith('completed'));
    expect(calls).toEqual([
      'drain',
      'delete-data',
      'drain',
      'terminate',
      'clear',
      'delete-auth',
      'reload',
    ]);
  });

  it('does not start destructive cleanup while offline', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const onResult = vi.fn();
    const beforeTerminate = vi.fn(() => Promise.resolve());
    const signOut = vi.fn(() => Promise.resolve());
    render(
      <UiProvider>
        <SyncProvider firestore={{} as Firestore} reloadApplication={vi.fn()}>
          <EndSessionButton
            beforeTerminate={beforeTerminate}
            discardPendingWrites={false}
            onResult={onResult}
            requireOnline
            signOut={signOut}
          />
        </SyncProvider>
      </UiProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Encerrar' }));

    await waitFor(() => expect(onResult).toHaveBeenCalledWith('online-required'));
    expect(beforeTerminate).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('keeps Firestore and Auth active when destructive cleanup fails', async () => {
    const failure = new Error('cleanup failed');
    const terminateFirestore = vi.fn(() => Promise.resolve());
    const signOut = vi.fn(() => Promise.resolve());
    const onResult = vi.fn();
    const onError = vi.fn();

    function FailureButton() {
      const sync = useSync();
      return (
        <button
          onClick={() => {
            void sync
              .endSession({
                beforeTerminate: () => Promise.reject(failure),
                discardPendingWrites: false,
                requireOnline: true,
                signOut,
              })
              .then(onResult, onError);
          }}
          type="button"
        >
          Excluir
        </button>
      );
    }

    render(
      <UiProvider>
        <SyncProvider
          drainPendingWrites={() => Promise.resolve()}
          firestore={{} as Firestore}
          reloadApplication={vi.fn()}
          terminateFirestore={terminateFirestore}
        >
          <FailureButton />
        </SyncProvider>
      </UiProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));

    await waitFor(() => expect(onError).toHaveBeenCalledWith(failure));
    expect(onResult).not.toHaveBeenCalled();
    expect(terminateFirestore).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('reloads with Auth intact when cache cleanup fails after termination', async () => {
    const failure = new Error('another tab owns IndexedDB');
    const reloadApplication = vi.fn();
    const signOut = vi.fn(() => Promise.resolve());
    const onError = vi.fn();

    function FailureButton() {
      const sync = useSync();
      return (
        <button
          onClick={() => {
            void sync
              .endSession({
                beforeTerminate: () => Promise.resolve(),
                discardPendingWrites: false,
                requireOnline: true,
                signOut,
              })
              .catch(onError);
          }}
          type="button"
        >
          Excluir
        </button>
      );
    }

    render(
      <UiProvider>
        <SyncProvider
          clearPersistentCache={() => Promise.reject(failure)}
          drainPendingWrites={() => Promise.resolve()}
          firestore={{} as Firestore}
          reloadApplication={reloadApplication}
          terminateFirestore={() => Promise.resolve()}
        >
          <FailureButton />
        </SyncProvider>
      </UiProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));

    await waitFor(() => expect(onError).toHaveBeenCalledWith(failure));
    expect(reloadApplication).toHaveBeenCalledOnce();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('discards pending offline writes only after consent and skips IndexedDB in memory mode', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    const calls: string[] = [];
    const clearPersistentCache = vi.fn(() => Promise.resolve());
    const onResult = vi.fn();
    render(
      <UiProvider>
        <SyncProvider
          clearPersistentCache={clearPersistentCache}
          drainPendingWrites={() => {
            calls.push('drain');
            return Promise.resolve();
          }}
          firestore={{} as Firestore}
          persistentCacheEnabled={false}
          reloadApplication={() => calls.push('reload')}
          terminateFirestore={() => {
            calls.push('terminate');
            return Promise.resolve();
          }}
        >
          <Source fromCache={false} pending />
          <EndSessionButton
            discardPendingWrites
            onResult={onResult}
            signOut={() => {
              calls.push('sign-out');
              return Promise.resolve();
            }}
          />
        </SyncProvider>
      </UiProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Encerrar' }));

    await waitFor(() => expect(onResult).toHaveBeenCalledWith('completed'));
    expect(calls).toEqual(['terminate', 'sign-out', 'reload']);
    expect(clearPersistentCache).not.toHaveBeenCalled();
  });
});
