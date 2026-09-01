export interface OwnedSharedListBlocker {
  code: 'owned_shared_lists';
  count: number;
}

export type AccountDeletionEligibility =
  | { eligible: true; blockers: readonly [] }
  | { eligible: false; blockers: readonly OwnedSharedListBlocker[] };

/**
 * Read-only boundary required before account deletion can be offered.
 * Implementations must evaluate the server-backed ownership state rather than
 * trusting list data that happened to be loaded in the current UI.
 */
export interface AccountDeletionEligibilityPort {
  check(uid: string): Promise<AccountDeletionEligibility>;
}

export type AccountDeletionPhase =
  | 'checking'
  | 'lists'
  | 'memberships'
  | 'invitations'
  | 'personal_data'
  | 'profile';

export interface AccountDeletionProgress {
  readonly phase: AccountDeletionPhase;
  readonly deletedDocuments: number;
}

export interface DeleteAccountDataCommand {
  readonly uid: string;
  /** Only verified e-mail identities may enumerate and remove received invitations. */
  readonly verifiedEmailNormalized: string | null;
}

export class AccountDeletionBlockedError extends Error {
  readonly code = 'owned-shared-lists';

  constructor(readonly blockerCount: number) {
    super(
      `Resolva ${blockerCount} ${blockerCount === 1 ? 'lista compartilhada' : 'listas compartilhadas'} antes de excluir a conta.`,
    );
    this.name = 'AccountDeletionBlockedError';
  }
}

/** Full destructive boundary; implementations must be retry-safe and re-check blockers. */
export interface AccountDeletionPort extends AccountDeletionEligibilityPort {
  deleteData(
    command: DeleteAccountDataCommand,
    onProgress?: (progress: AccountDeletionProgress) => void,
  ): Promise<void>;
}
