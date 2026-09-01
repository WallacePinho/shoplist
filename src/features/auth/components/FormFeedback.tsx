import { Box, HStack, Text } from '@chakra-ui/react';
import { CircleAlert, CircleCheck } from 'lucide-react';

export function FormError({ message }: { message: string }) {
  return (
    <HStack
      align="start"
      bg="app.dangerSubtle"
      borderRadius="control"
      color="app.danger"
      gap="2"
      px="3"
      py="2.5"
      role="alert"
    >
      <Box aria-hidden="true" flexShrink="0" mt="0.5">
        <CircleAlert size={17} />
      </Box>
      <Text fontSize="sm">{message}</Text>
    </HStack>
  );
}

export function FormSuccess({ message }: { message: string }) {
  return (
    <HStack
      align="start"
      bg="app.accentSubtle"
      borderRadius="control"
      color="app.accent"
      gap="2"
      px="3"
      py="2.5"
      role="status"
    >
      <Box aria-hidden="true" flexShrink="0" mt="0.5">
        <CircleCheck size={17} />
      </Box>
      <Text fontSize="sm">{message}</Text>
    </HStack>
  );
}
