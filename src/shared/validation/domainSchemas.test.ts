import { describe, expect, it } from 'vitest';

import {
  createInvitationInputSchema,
  createListInputSchema,
  currencyInputSchema,
  listItemInputSchema,
  normalizedEmailSchema,
  quantityInputSchema,
  recurrenceConfigSchema,
} from './index';

describe('fundamental domain validation', () => {
  it('trims and normalizes email addresses', () => {
    expect(normalizedEmailSchema.parse(' PESSOA@Example.com ')).toBe('pessoa@example.com');
    expect(normalizedEmailSchema.safeParse('not-an-email').success).toBe(false);
  });

  it('transforms localized form inputs at the boundary', () => {
    expect(currencyInputSchema.parse('R$ 31,90')).toBe(3_190);
    expect(quantityInputSchema.parse('1,5')).toBe(1.5);
    expect(currencyInputSchema.safeParse('1,999').success).toBe(false);
    expect(quantityInputSchema.safeParse('0').success).toBe(false);
  });

  it('validates recurrence intervals as a discriminated union', () => {
    expect(recurrenceConfigSchema.parse({ type: 'weekly', interval: 2 })).toEqual({
      type: 'weekly',
      interval: 2,
    });
    expect(recurrenceConfigSchema.safeParse({ type: 'monthly', interval: 0 }).success).toBe(false);
  });

  it('validates a list creation command', () => {
    expect(
      createListInputSchema.parse({
        name: '  Compras Agosto ',
        type: 'shopping',
        budgetCents: 70_000,
        sortMode: 'category',
      }),
    ).toMatchObject({
      name: 'Compras Agosto',
      type: 'shopping',
      budgetCents: 70_000,
    });
  });

  it('adds a normalized snapshot name to list item input', () => {
    expect(
      listItemInputSchema.parse({
        name: ' Pão de Açúcar ',
        quantity: 1.5,
        links: [
          {
            id: 'official',
            label: 'Loja oficial',
            url: 'https://example.com/produto',
          },
        ],
      }),
    ).toMatchObject({
      name: 'Pão de Açúcar',
      normalizedName: 'pao de acucar',
    });
  });

  it('rejects unsafe external links', () => {
    expect(
      listItemInputSchema.safeParse({
        name: 'Produto',
        links: [{ id: 'bad', url: 'javascript:alert(1)' }],
      }).success,
    ).toBe(false);
  });

  it('requires normalized email only for email invitations', () => {
    expect(
      createInvitationInputSchema.parse({
        type: 'email',
        listId: 'list-1',
        role: 'editor',
        inviteeEmailNormalized: ' Bel@Example.com ',
      }),
    ).toMatchObject({ inviteeEmailNormalized: 'bel@example.com' });

    expect(
      createInvitationInputSchema.safeParse({
        type: 'link',
        listId: 'list-1',
        role: 'owner',
      }).success,
    ).toBe(false);
  });
});
