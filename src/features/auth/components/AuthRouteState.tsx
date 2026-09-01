import { Spinner, Stack, Text } from '@chakra-ui/react';

import { getAuthErrorMessage } from '../domain';

export function AuthRouteLoading() {
  return (
    <Stack align="center" gap="3" justify="center" minH="100dvh" role="status">
      <Spinner color="app.accent" size="lg" />
      <Text color="app.muted" fontSize="sm">
        Verificando sua sessão...
      </Text>
    </Stack>
  );
}

export function AuthRouteError({ error }: { error: unknown }) {
  return (
    <Stack align="center" gap="2" justify="center" minH="100dvh" px="6" role="alert">
      <Text color="app.text" fontWeight="semibold">
        Não foi possível verificar sua sessão
      </Text>
      <Text color="app.muted" fontSize="sm" maxW="md" textAlign="center">
        {getAuthErrorMessage(error)}
      </Text>
    </Stack>
  );
}
