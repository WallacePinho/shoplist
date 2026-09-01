import { zodResolver } from '@hookform/resolvers/zod';
import { Button, Field, HStack, Input, Link as ChakraLink, Stack, Text } from '@chakra-ui/react';
import { LogIn } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';

import { AuthPageLayout, FormError } from '../components';
import { useAuth } from '../context';
import { getAuthErrorMessage } from '../domain';
import { getSafeAuthReturnPath } from '../routing';
import { loginSchema, type LoginFormInput, type LoginFormValues } from '../validation';

export function LoginPage() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [operationError, setOperationError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const {
    formState: { errors, isSubmitting },
    handleSubmit,
    register,
  } = useForm<LoginFormInput, unknown, LoginFormValues>({
    defaultValues: { email: '', password: '' },
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = handleSubmit(async (values) => {
    setOperationError(null);
    try {
      await auth.loginWithEmail(values);
      void navigate(getSafeAuthReturnPath(location.state), { replace: true });
    } catch (error: unknown) {
      setOperationError(getAuthErrorMessage(error));
    }
  });

  const handleGoogleLogin = async () => {
    setOperationError(null);
    setGoogleLoading(true);
    try {
      await auth.loginWithGoogle();
      void navigate(getSafeAuthReturnPath(location.state), { replace: true });
    } catch (error: unknown) {
      setOperationError(getAuthErrorMessage(error));
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <AuthPageLayout
      description="Acesse suas listas pessoais e compartilhadas."
      footer={
        <Text>
          Ainda não tem conta?{' '}
          <ChakraLink asChild color="app.accent" fontWeight="semibold">
            <RouterLink to="/auth/register">Criar conta</RouterLink>
          </ChakraLink>
        </Text>
      }
      title="Entrar no Junto Lista"
    >
      <Stack asChild gap="4">
        <form
          noValidate
          onSubmit={(event) => {
            void onSubmit(event);
          }}
        >
          {operationError ? <FormError message={operationError} /> : null}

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
            <HStack justify="space-between" width="full">
              <Field.Label>Senha</Field.Label>
              <ChakraLink asChild color="app.accent" fontSize="sm">
                <RouterLink to="/auth/forgot-password">Esqueci minha senha</RouterLink>
              </ChakraLink>
            </HStack>
            <Input autoComplete="current-password" type="password" {...register('password')} />
            <Field.ErrorText>{errors.password?.message}</Field.ErrorText>
          </Field.Root>

          <Button
            colorPalette="teal"
            disabled={googleLoading}
            loading={isSubmitting}
            loadingText="Entrando..."
            type="submit"
            width="full"
          >
            Entrar
          </Button>

          <HStack aria-hidden="true" color="app.muted" gap="3">
            <Text as="span" bg="app.border" height="1px" flex="1" />
            <Text as="span" fontSize="xs" textTransform="uppercase">
              ou
            </Text>
            <Text as="span" bg="app.border" height="1px" flex="1" />
          </HStack>

          <Button
            disabled={isSubmitting}
            loading={googleLoading}
            loadingText="Abrindo Google..."
            onClick={() => void handleGoogleLogin()}
            type="button"
            variant="outline"
            width="full"
          >
            <LogIn aria-hidden="true" />
            Continuar com Google
          </Button>
        </form>
      </Stack>
    </AuthPageLayout>
  );
}
