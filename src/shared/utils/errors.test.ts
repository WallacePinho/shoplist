import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { mapError, mapErrorToMessage } from './errors';

describe('error mapping', () => {
  it('maps authorization failures to safe Portuguese copy', () => {
    expect(mapError({ code: 'permission-denied' })).toEqual({
      code: 'authorization',
      message: 'Você não tem permissão para realizar esta ação.',
      retryable: false,
    });
  });

  it('does not reveal whether an account exists during login', () => {
    expect(mapErrorToMessage({ code: 'auth/user-not-found' })).toBe('E-mail ou senha incorretos.');
    expect(mapErrorToMessage({ code: 'auth/wrong-password' })).toBe('E-mail ou senha incorretos.');
  });

  it('recognizes network TypeErrors and falls back safely', () => {
    expect(mapError(new TypeError('Failed to fetch')).code).toBe('network');
    expect(mapError(new Error('database internals'))).toEqual({
      code: 'unknown',
      message: 'Não foi possível concluir a ação. Tente novamente.',
      retryable: true,
    });
  });

  it('keeps localized validation feedback without exposing unknown errors', () => {
    const schema = z.string().min(2, 'Informe pelo menos dois caracteres.');
    const result = schema.safeParse('');
    if (result.success) throw new Error('A validação deveria rejeitar uma string vazia.');

    expect(mapError(result.error)).toEqual({
      code: 'invalid_input',
      message: 'Informe pelo menos dois caracteres.',
      retryable: false,
    });
    expect(mapErrorToMessage(new Error('internal collection/path'))).not.toContain(
      'internal collection/path',
    );
  });
});
