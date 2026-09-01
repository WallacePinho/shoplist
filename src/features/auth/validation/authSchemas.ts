import { z } from 'zod';

import { nameSchema, normalizedEmailSchema } from '@/shared/validation';

export const passwordSchema = z
  .string()
  .min(8, 'Use pelo menos 8 caracteres.')
  .max(128, 'Use no máximo 128 caracteres.');

export const loginSchema = z.object({
  email: normalizedEmailSchema,
  password: z.string().min(1, 'Informe sua senha.'),
});

export const registrationSchema = z
  .object({
    displayName: nameSchema,
    email: normalizedEmailSchema,
    password: passwordSchema,
    passwordConfirmation: z.string(),
  })
  .refine((values) => values.password === values.passwordConfirmation, {
    message: 'As senhas não coincidem.',
    path: ['passwordConfirmation'],
  });

export const passwordResetSchema = z.object({
  email: normalizedEmailSchema,
});

export const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, 'Informe sua senha atual.'),
    newPassword: passwordSchema,
    newPasswordConfirmation: z.string(),
  })
  .refine((values) => values.newPassword === values.newPasswordConfirmation, {
    message: 'As senhas não coincidem.',
    path: ['newPasswordConfirmation'],
  });

export const profileSchema = z.object({
  displayName: nameSchema,
});

export type LoginFormInput = z.input<typeof loginSchema>;
export type LoginFormValues = z.output<typeof loginSchema>;
export type RegistrationFormInput = z.input<typeof registrationSchema>;
export type RegistrationFormValues = z.output<typeof registrationSchema>;
export type PasswordResetFormInput = z.input<typeof passwordResetSchema>;
export type PasswordResetFormValues = z.output<typeof passwordResetSchema>;
export type PasswordChangeFormInput = z.input<typeof passwordChangeSchema>;
export type PasswordChangeFormValues = z.output<typeof passwordChangeSchema>;
export type ProfileFormInput = z.input<typeof profileSchema>;
export type ProfileFormValues = z.output<typeof profileSchema>;
