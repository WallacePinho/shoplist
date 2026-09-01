import { describe, expect, it } from 'vitest';

import { ShoppingPendingWritesError } from '../application';
import { mapShoppingErrorToMessage } from './shoppingErrorMessage';

describe('mapShoppingErrorToMessage', () => {
  it('preserves actionable messages from trusted shopping errors', () => {
    expect(mapShoppingErrorToMessage(new ShoppingPendingWritesError())).toBe(
      'Aguarde a sincronização das alterações antes de finalizar a compra.',
    );

    const conflict = new Error('Já existe uma compra em andamento nesta lista.');
    conflict.name = 'FirestoreShoppingConflictError';
    expect(mapShoppingErrorToMessage(conflict)).toBe(
      'Já existe uma compra em andamento nesta lista.',
    );
  });

  it('never exposes an arbitrary technical message', () => {
    expect(mapShoppingErrorToMessage(new Error('internal path /secret'))).toBe(
      'Não foi possível concluir a ação. Tente novamente.',
    );
  });
});
