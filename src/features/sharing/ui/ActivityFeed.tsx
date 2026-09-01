import { Box, Button, HStack, Stack, Text } from '@chakra-ui/react';
import { History } from 'lucide-react';

import { EmptyState, ErrorState, LoadingState } from '@/shared/components';
import { formatDateTimePtBr } from '@/shared/utils';
import { useSyncSource } from '@/features/sync';

import { describeActivity } from '../domain';
import { MemberAvatar } from './MemberAvatar';
import { useActivityFeed } from './useSharingData';

export interface ActivityFeedProps {
  readonly listId: string;
}

export function ActivityFeed({ listId }: ActivityFeedProps) {
  const activity = useActivityFeed(listId);
  useSyncSource(`sharing:activity:${listId}`, activity, !activity.loading);

  if (activity.loading) return <LoadingState label="Carregando atividade recente" rows={4} />;
  if (activity.error !== null && activity.value.length === 0) {
    return <ErrorState onRetry={activity.retry} title="Não foi possível carregar a atividade" />;
  }
  if (activity.value.length === 0) {
    return (
      <EmptyState
        compact
        description="Ações colaborativas relevantes aparecerão aqui."
        icon={History}
        title="Nenhuma atividade ainda"
      />
    );
  }

  return (
    <Stack aria-label="Atividade recente" gap="0">
      {activity.value.map((entry) => {
        const actorName = entry.actorNameSnapshot?.trim() || 'Alguém';
        return (
          <HStack
            align="flex-start"
            borderBottomColor="app.border"
            borderBottomWidth="1px"
            gap="3"
            key={entry.id}
            py="3"
          >
            <MemberAvatar name={actorName} size="sm" />
            <Box flex="1" minW="0">
              <Text color="app.text" fontSize="sm">
                {describeActivity(entry)}
              </Text>
              <Text color="app.muted" fontSize="xs">
                {formatDateTimePtBr(entry.createdAt)}
              </Text>
            </Box>
          </HStack>
        );
      })}
      {activity.error !== null ? (
        <Text color="app.danger" fontSize="sm" py="3" role="alert">
          Não foi possível carregar atividades mais antigas.
        </Text>
      ) : null}
      {activity.hasMore ? (
        <Button
          alignSelf="center"
          loading={activity.loadingMore}
          loadingText="Carregando..."
          mt="4"
          onClick={() => void activity.loadMore()}
          variant="outline"
        >
          Carregar atividades anteriores
        </Button>
      ) : null}
    </Stack>
  );
}
