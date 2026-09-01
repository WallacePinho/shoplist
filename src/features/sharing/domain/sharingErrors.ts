export type SharingErrorCode =
  | 'email_not_verified'
  | 'invitation_expired'
  | 'invitation_not_pending'
  | 'invitation_not_found'
  | 'invitation_recipient_mismatch'
  | 'invalid_token'
  | 'owner_cannot_leave'
  | 'permission_denied'
  | 'self_invitation';

const SHARING_ERROR_MESSAGES: Readonly<Record<SharingErrorCode, string>> = Object.freeze({
  email_not_verified: 'Confirme seu e-mail antes de acessar convites enviados por e-mail.',
  invitation_expired: 'Este convite expirou.',
  invitation_not_pending: 'Este convite já foi respondido ou revogado.',
  invitation_not_found: 'Convite não encontrado.',
  invitation_recipient_mismatch: 'Este convite foi enviado para outro e-mail.',
  invalid_token: 'O link de convite é inválido.',
  owner_cannot_leave: 'O owner não pode sair da própria lista.',
  permission_denied: 'Somente o owner pode gerenciar o compartilhamento.',
  self_invitation: 'Você já é owner desta lista e não pode convidar o próprio e-mail.',
});

export class SharingError extends Error {
  constructor(readonly code: SharingErrorCode) {
    super(SHARING_ERROR_MESSAGES[code]);
    this.name = 'SharingError';
  }
}

export function sharingErrorMessage(error: unknown): string | null {
  return error instanceof SharingError ? error.message : null;
}
