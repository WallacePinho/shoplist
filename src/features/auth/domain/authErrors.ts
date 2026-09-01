export const AUTH_FEATURE_ERROR_CODES = [
  'authentication_required',
  'current_password_required',
  'account_deletion_reauthentication_unsupported',
  'account_identity_changed',
  'email_required',
  'password_provider_required',
  'phone_authentication_disabled',
  'invalid_phone_number',
] as const;

export type AuthFeatureErrorCode = (typeof AUTH_FEATURE_ERROR_CODES)[number];

export class AuthFeatureError extends Error {
  readonly code: AuthFeatureErrorCode;

  constructor(code: AuthFeatureErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'AuthFeatureError';
    this.code = code;
  }
}

const AUTH_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  'auth/account-exists-with-different-credential':
    'Este e-mail já está vinculado a outra forma de entrada.',
  'auth/cancelled-popup-request': 'A entrada com Google foi cancelada.',
  'auth/credential-already-in-use': 'Esta credencial já está vinculada a outra conta.',
  'auth/email-already-in-use': 'Já existe uma conta com este e-mail.',
  'auth/expired-action-code': 'Este link expirou. Solicite um novo e-mail.',
  'auth/invalid-action-code': 'Este link não é mais válido. Solicite um novo e-mail.',
  'auth/invalid-credential': 'E-mail ou senha incorretos.',
  'auth/invalid-email': 'Informe um e-mail válido.',
  'auth/invalid-password': 'Confira a senha informada.',
  'auth/invalid-phone-number': 'Informe o telefone no formato internacional.',
  'auth/invalid-verification-code': 'O código informado não é válido.',
  'auth/missing-password': 'Informe sua senha.',
  'auth/network-request-failed':
    'Sem conexão com o serviço. Verifique sua internet e tente novamente.',
  'auth/operation-not-allowed': 'Esta forma de entrada não está disponível.',
  'auth/popup-blocked':
    'O navegador bloqueou a janela do Google. Permita pop-ups e tente novamente.',
  'auth/popup-closed-by-user': 'A janela do Google foi fechada antes de concluir a entrada.',
  'auth/quota-exceeded': 'O limite temporário de envios foi atingido. Tente mais tarde.',
  'auth/requires-recent-login':
    'Por segurança, confirme sua identidade novamente antes de continuar.',
  'auth/session-expired': 'O código expirou. Solicite um novo código.',
  'auth/too-many-requests': 'Muitas tentativas. Aguarde um pouco e tente novamente.',
  'auth/user-disabled': 'Esta conta está desativada.',
  'auth/user-not-found': 'E-mail ou senha incorretos.',
  'auth/user-token-expired': 'Sua sessão expirou. Entre novamente.',
  'auth/weak-password': 'Use uma senha mais forte, com pelo menos 8 caracteres.',
  'auth/wrong-password': 'E-mail ou senha incorretos.',
  authentication_required: 'Entre novamente para continuar.',
  current_password_required: 'Informe sua senha atual para confirmar a exclusão.',
  account_deletion_reauthentication_unsupported:
    'Esta forma de entrada ainda não permite confirmar a exclusão neste dispositivo.',
  account_identity_changed:
    'A identidade autenticada mudou. Recarregue a página e confirme a exclusão novamente.',
  email_required: 'Esta conta não possui um e-mail disponível.',
  invalid_phone_number: 'Informe o telefone no formato internacional, como +5511999999999.',
  password_provider_required:
    'Esta conta usa outro método de entrada. A senha deve ser gerenciada por esse provedor.',
  phone_authentication_disabled: 'A entrada por telefone não está habilitada neste ambiente.',
};

function extractErrorCode(error: unknown): string | null {
  if (error instanceof AuthFeatureError) {
    return error.code;
  }

  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null;
  }

  const code = error.code;
  return typeof code === 'string' ? code.replace(/^firebase:/, '') : null;
}

export function getAuthErrorMessage(error: unknown): string {
  const code = extractErrorCode(error);

  if (code !== null) {
    const message = AUTH_ERROR_MESSAGES[code];
    if (message !== undefined) {
      return message;
    }
  }

  return 'Não foi possível concluir a ação. Tente novamente.';
}
