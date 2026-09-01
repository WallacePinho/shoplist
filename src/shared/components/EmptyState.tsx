import { Box, Stack, Text } from '@chakra-ui/react';
import { ListPlus } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export type EmptyStateProps = {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: LucideIcon;
  compact?: boolean;
};

export function EmptyState({
  action,
  compact = false,
  description,
  icon: StateIcon = ListPlus,
  title,
}: EmptyStateProps) {
  return (
    <Stack
      align="center"
      bg="app.surface"
      borderColor="app.border"
      borderRadius="panel"
      borderStyle="dashed"
      borderWidth="1px"
      gap="3"
      px={{ base: '5', md: '8' }}
      py={compact ? '7' : { base: '10', md: '14' }}
      textAlign="center"
    >
      <Box aria-hidden="true" bg="app.accentSubtle" borderRadius="full" color="app.accent" p="3">
        <StateIcon size={compact ? 22 : 26} strokeWidth={1.8} />
      </Box>
      <Stack align="center" gap="1" maxW="md">
        <Text color="app.text" fontSize="md" fontWeight="semibold">
          {title}
        </Text>
        {description ? (
          <Text color="app.muted" fontSize="sm">
            {description}
          </Text>
        ) : null}
      </Stack>
      {action ? <Box mt="2">{action}</Box> : null}
    </Stack>
  );
}
