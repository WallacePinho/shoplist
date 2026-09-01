import { ZodError } from 'zod';

export const USER_FACING_ERROR_CODES = [
  'authentication',
  'authorization',
  'conflict',
  'invalid_input',
  'network',
  'not_found',
  'rate_limited',
  'unknown',
] as const;

export type UserFacingErrorCode = (typeof USER_FACING_ERROR_CODES)[number];

export interface UserFacingError {
  code: UserFacingErrorCode;
  message: string;
  retryable: boolean;
}

const ERROR_BY_EXTERNAL_CODE: Readonly<
  Record<string, Omit<UserFacingError, 'code'> & { code: UserFacingErrorCode }>
> = {
  'auth/email-already-in-use': {
    code: 'conflict',
    message: 'Já existe uma conta com este e-mail.',
    retryable: false,
  },
  'auth/invalid-credential': {
    code: 'authentication',
    message: 'E-mail ou senha incorretos.',
    retryable: false,
  },
  'auth/invalid-email': {
    code: 'invalid_input',
    message: 'Informe um e-mail válido.',
    retryable: false,
  },
  'auth/network-request-failed': {
    code: 'network',
    message: 'Não foi possível conectar. Verifique sua internet e tente novamente.',
    retryable: true,
  },
  'auth/too-many-requests': {
    code: 'rate_limited',
    message: 'Muitas tentativas. Aguarde um pouco e tente novamente.',
    retryable: true,
  },
  'auth/user-not-found': {
    code: 'authentication',
    message: 'E-mail ou senha incorretos.',
    retryable: false,
  },
  'auth/weak-password': {
    code: 'invalid_input',
    message: 'Escolha uma senha mais forte.',
    retryable: false,
  },
  'auth/wrong-password': {
    code: 'authentication',
    message: 'E-mail ou senha incorretos.',
    retryable: false,
  },
  'firestore/permission-denied': {
    code: 'authorization',
    message: 'Você não tem permissão para realizar esta ação.',
    retryable: false,
  },
  'permission-denied': {
    code: 'authorization',
    message: 'Você não tem permissão para realizar esta ação.',
    retryable: false,
  },
  unavailable: {
    code: 'network',
    message: 'Serviço temporariamente indisponível. Tente novamente.',
    retryable: true,
  },
  'deadline-exceeded': {
    code: 'network',
    message: 'A operação demorou demais. Tente novamente.',
    retryable: true,
  },
  'not-found': {
    code: 'not_found',
    message: 'O conteúdo solicitado não foi encontrado.',
    retryable: false,
  },
  'already-exists': {
    code: 'conflict',
    message: 'Este conteúdo já existe.',
    retryable: false,
  },
  aborted: {
    code: 'conflict',
    message: 'Os dados foram alterados em outro lugar. Tente novamente.',
    retryable: true,
  },
};

const UNKNOWN_ERROR: UserFacingError = {
  code: 'unknown',
  message: 'Não foi possível concluir a ação. Tente novamente.',
  retryable: true,
};

function extractExternalCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null;
  }

  const code = error.code;
  return typeof code === 'string' ? code : null;
}

export function mapError(error: unknown): UserFacingError {
  if (error instanceof ZodError) {
    return {
      code: 'invalid_input',
      message: error.issues[0]?.message ?? 'Revise os dados informados.',
      retryable: false,
    };
  }

  const externalCode = extractExternalCode(error);
  if (externalCode !== null) {
    const normalizedCode = externalCode.replace(/^firebase:/, '');
    const mapped = ERROR_BY_EXTERNAL_CODE[normalizedCode];
    if (mapped !== undefined) {
      return mapped;
    }
  }

  if (error instanceof TypeError && /network|fetch|offline/i.test(error.message)) {
    return {
      code: 'network',
      message: 'Não foi possível conectar. Verifique sua internet e tente novamente.',
      retryable: true,
    };
  }

  return UNKNOWN_ERROR;
}

export function mapErrorToMessage(error: unknown): string {
  return mapError(error).message;
}
