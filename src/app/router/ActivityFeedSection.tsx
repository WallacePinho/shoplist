import { Box, Heading } from '@chakra-ui/react';

import { featureFlags } from '@/app/config/featureFlags';
import { ActivityFeed } from '@/features/sharing/ui/ActivityFeed';

export interface ActivityFeedSectionProps {
  readonly listId: string;
  readonly enabled?: boolean;
}

/** Keeps the optional activity surface behind the configured feature flag. */
export function ActivityFeedSection({
  enabled = featureFlags.activityFeedEnabled,
  listId,
}: ActivityFeedSectionProps) {
  if (!enabled) return null;

  return (
    <Box
      bg="app.surface"
      borderColor="app.border"
      borderRadius="panel"
      borderWidth="1px"
      p={{ base: '4', md: '5' }}
    >
      <Heading as="h2" fontSize="lg" mb="3">
        Atividade recente
      </Heading>
      <ActivityFeed listId={listId} />
    </Box>
  );
}
