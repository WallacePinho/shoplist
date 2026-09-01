import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Link as ChakraLink, Stack } from '@chakra-ui/react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link as RouterLink } from 'react-router-dom';

import { AuthPageLayout, FormError, FormSuccess } from '../components';
import { useAuth } from '../context';
import { getAuthErrorMessage } from '../domain';
import {
  passwordResetSchema,
  type PasswordResetFormInput,
  type PasswordResetFormValues,
} from '../validation';

export function ForgotPasswordPage() {
  const auth = useAuth();
  const [operationError, setOperationError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<PasswordResetFormInput, unknown, PasswordResetFormValues>({
    defaultValues: { email: '' },
    resolver: zodResolver(passwordResetSchema),
  });

  const onSubmit = handleSubmit(async (values) => {
    setOperationError(null);
    try {
      await auth.sendPasswordReset(values.email);
      setSent(true);
    } catch (error: unknown) {
      setOperationError(getAuthErrorMessage(error));
    }
  });

  return (
    <AuthPageLayout
      description="Enviaremos instruções caso exista uma conta para este e-mail."
      footer={
        <ChakraLink asChild color="app.accent" fontWeight="semibold">
          <RouterLink to="/auth/login">Voltar para entrar</RouterLink>
        </ChakraLink>
      }
      title="Recuperar senha"
    >
      <Stack asChild gap="4">
        <form
          noValidate
          onSubmit={(event) => {
            void onSubmit(event);
          }}
        >
          {operationError ? <FormError message={operationError} /> : null}
          {sent ? (
            <FormSuccess message="Se houver uma conta com este e-mail, as instruções chegarão em instantes." />
          ) : null}

          <Field.Root invalid={Boolean(errors.email)}>
            <Field.Label>E-mail</Field.Label>
            <Input
              autoCapitalize="none"
              autoComplete="email"
              inputMode="email"
              placeholder="voce@exemplo.com"
              type="email"
              {...register('email')}
            />
            <Field.ErrorText>{errors.email?.message}</Field.ErrorText>
          </Field.Root>

          <Button
            colorPalette="teal"
            loading={isSubmitting}
            loadingText="Enviando..."
            type="submit"
            width="full"
          >
            Enviar instruções
          </Button>
        </form>
      </Stack>
    </AuthPageLayout>
  );
}
