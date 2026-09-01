import { Box, Button, Stack, Text } from '@chakra-ui/react';
import { CircleAlert, RotateCcw } from 'lucide-react';

export type ErrorStateProps = {
  title?: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
};

export function ErrorState({
  description = 'Não foi possível carregar este conteúdo. Tente novamente em instantes.',
  onRetry,
  retryLabel = 'Tentar novamente',
  title = 'Algo deu errado',
}: ErrorStateProps) {
  return (
    <Stack
      align="center"
      bg="app.surface"
      borderColor="app.border"
      borderRadius="panel"
      borderWidth="1px"
      gap="3"
      px={{ base: '5', md: '8' }}
      py={{ base: '9', md: '12' }}
      role="alert"
      textAlign="center"
    >
      <Box aria-hidden="true" bg="app.dangerSubtle" borderRadius="full" color="app.danger" p="3">
        <CircleAlert size={25} strokeWidth={1.8} />
      </Box>
      <Stack align="center" gap="1" maxW="md">
        <Text color="app.text" fontSize="md" fontWeight="semibold">
          {title}
        </Text>
        <Text color="app.muted" fontSize="sm">
          {description}
        </Text>
      </Stack>
      {onRetry ? (
        <Button colorPalette="teal" mt="2" onClick={onRetry} variant="outline">
          <RotateCcw aria-hidden="true" />
          {retryLabel}
        </Button>
      ) : null}
    </Stack>
  );
}
