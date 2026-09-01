import { z } from 'zod';

import { parseCurrency } from '../utils/money';
import { parseQuantity } from '../utils/quantity';
import { normalizeEmail } from '../utils/search';

export const entityIdSchema = z
  .string()
  .trim()
  .min(1, 'Informe um identificador.')
  .max(256, 'O identificador é muito longo.')
  .refine((value) => !value.includes('/'), 'O identificador não pode conter barras.');

export const nameSchema = z
  .string()
  .trim()
  .min(1, 'Informe um nome.')
  .max(120, 'Use no máximo 120 caracteres.');

export const descriptionSchema = z.string().trim().max(2_000, 'Use no máximo 2.000 caracteres.');

export const notesSchema = z.string().trim().max(4_000, 'Use no máximo 4.000 caracteres.');

export const normalizedEmailSchema = z
  .string()
  .trim()
  .email('Informe um e-mail válido.')
  .transform(normalizeEmail);

export const httpUrlSchema = z
  .string()
  .trim()
  .max(2_048, 'O link é muito longo.')
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Informe um link http ou https válido.');

export const nonNegativeCentsSchema = z
  .number()
  .int('O valor deve estar em centavos inteiros.')
  .nonnegative('O valor não pode ser negativo.')
  .refine(Number.isSafeInteger, 'O valor informado é muito alto.');

export const positiveCentsSchema = nonNegativeCentsSchema.refine(
  (value) => value > 0,
  'O valor deve ser maior que zero.',
);

/** A form-facing BRL string transformed into integer cents. */
export const currencyInputSchema = z
  .string()
  .transform((value, context): number => {
    const cents = parseCurrency(value);
    if (cents === null) {
      context.addIssue({
        code: 'custom',
        message: 'Informe um valor válido.',
      });
      return z.NEVER;
    }

    return cents;
  })
  .pipe(nonNegativeCentsSchema);

export const quantitySchema = z
  .number()
  .finite('Informe uma quantidade válida.')
  .positive('A quantidade deve ser maior que zero.')
  .max(1_000_000, 'A quantidade informada é muito alta.');

/** A form-facing pt-BR decimal string transformed into a quantity number. */
export const quantityInputSchema = z
  .string()
  .transform((value, context): number => {
    const quantity = parseQuantity(value);
    if (quantity === null) {
      context.addIssue({
        code: 'custom',
        message: 'Informe uma quantidade válida.',
      });
      return z.NEVER;
    }

    return quantity;
  })
  .pipe(quantitySchema);

export const optionalNullableTextSchema = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? null : value))
  .nullable()
  .optional();
