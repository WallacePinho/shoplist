import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, Input, Link as ChakraLink, Stack, Text } from '@chakra-ui/react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link as RouterLink, useNavigate } from 'react-router-dom';

import { AuthPageLayout, FormError } from '../components';
import { useAuth } from '../context';
import { getAuthErrorMessage } from '../domain';
import {
  registrationSchema,
  type RegistrationFormInput,
  type RegistrationFormValues,
} from '../validation';

export function RegisterPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [operationError, setOperationError] = useState<string | null>(null);
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<RegistrationFormInput, unknown, RegistrationFormValues>({
    defaultValues: {
      displayName: '',
      email: '',
      password: '',
      passwordConfirmation: '',
    },
    resolver: zodResolver(registrationSchema),
  });

  const onSubmit = handleSubmit(async (values) => {
    setOperationError(null);
    try {
      const result = await auth.registerWithEmail({
        displayName: values.displayName,
        email: values.email,
        password: values.password,
      });
      void navigate(result.verificationEmailSent ? '/app/lists' : '/app/settings', {
        replace: true,
        state: result.verificationEmailSent ? undefined : { verificationEmailFailed: true },
      });
    } catch (error: unknown) {
      setOperationError(getAuthErrorMessage(error));
    }
  });

  return (
    <AuthPageLayout
      description="Crie sua conta para manter as listas sincronizadas."
      footer={
        <Text>
          Já tem conta?{' '}
          <ChakraLink asChild color="app.accent" fontWeight="semibold">
            <RouterLink to="/auth/login">Entrar</RouterLink>
          </ChakraLink>
        </Text>
      }
      title="Criar sua conta"
    >
      <Stack asChild gap="4">
        <form
          noValidate
          onSubmit={(event) => {
            void onSubmit(event);
          }}
        >
          {operationError ? <FormError message={operationError} /> : null}

          <Field.Root invalid={Boolean(errors.displayName)}>
            <Field.Label>Nome</Field.Label>
            <Input
              autoComplete="name"
              placeholder="Como podemos chamar você?"
              {...register('displayName')}
            />
            <Field.ErrorText>{errors.displayName?.message}</Field.ErrorText>
          </Field.Root>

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

          <Field.Root invalid={Boolean(errors.password)}>
            <Field.Label>Senha</Field.Label>
            <Input autoComplete="new-password" type="password" {...register('password')} />
            <Field.HelperText>Use pelo menos 8 caracteres.</Field.HelperText>
            <Field.ErrorText>{errors.password?.message}</Field.ErrorText>
          </Field.Root>

          <Field.Root invalid={Boolean(errors.passwordConfirmation)}>
            <Field.Label>Confirmar senha</Field.Label>
            <Input
              autoComplete="new-password"
              type="password"
              {...register('passwordConfirmation')}
            />
            <Field.ErrorText>{errors.passwordConfirmation?.message}</Field.ErrorText>
          </Field.Root>

          <Button
            colorPalette="teal"
            loading={isSubmitting}
            loadingText="Criando conta..."
            type="submit"
            width="full"
          >
            Criar conta
          </Button>

          <Text color="app.muted" fontSize="xs" textAlign="center">
            Ao continuar, enviaremos uma confirmação para o seu e-mail.
          </Text>
        </form>
      </Stack>
    </AuthPageLayout>
  );
}
