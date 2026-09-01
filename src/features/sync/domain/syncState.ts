export type ConnectivityState = 'online' | 'offline';
export type SyncDisplayState = 'synced' | 'syncing' | 'offline' | 'error';

export interface SyncSourceSignal {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface SyncStateInput {
  readonly connectivity: ConnectivityState;
  readonly sources: readonly SyncSourceSignal[];
  readonly hasServerConfirmation: boolean;
  readonly retrying: boolean;
  readonly error: unknown;
}

export interface SyncViewState {
  readonly state: SyncDisplayState;
  readonly hasPendingWrites: boolean;
  readonly hasCachedData: boolean;
  readonly label: string;
  readonly description: string;
}

/**
 * Derives honest UI state without treating `fromCache` as proof of being
 * offline or `navigator.onLine` as proof that Firestore reached the server.
 */
export function deriveSyncView(input: SyncStateInput): SyncViewState {
  const hasPendingWrites = input.sources.some((source) => source.hasPendingWrites);
  const hasCachedData = input.sources.some((source) => source.fromCache);

  if (input.connectivity === 'offline') {
    return {
      state: 'offline',
      hasPendingWrites,
      hasCachedData,
      label: 'Offline',
      description: hasPendingWrites
        ? 'Alterações aguardam conexão e serão sincronizadas automaticamente.'
        : 'Você pode continuar com os dados já carregados.',
    };
  }

  if (input.error !== null) {
    return {
      state: 'error',
      hasPendingWrites,
      hasCachedData,
      label: 'Erro de sincronização',
      description: 'Uma alteração foi rejeitada ou a conexão não pôde ser confirmada.',
    };
  }

  if (input.retrying || hasPendingWrites || hasCachedData || !input.hasServerConfirmation) {
    return {
      state: 'syncing',
      hasPendingWrites,
      hasCachedData,
      label: 'Sincronizando',
      description: hasPendingWrites
        ? 'Alterações locais aguardam confirmação do servidor.'
        : hasCachedData
          ? 'Dados em cache; verificando se há informações mais recentes.'
          : 'Confirmando conexão com o servidor.',
    };
  }

  return {
    state: 'synced',
    hasPendingWrites: false,
    hasCachedData: false,
    label: 'Sincronizado',
    description: 'Os dados visíveis foram confirmados pelo servidor.',
  };
}
