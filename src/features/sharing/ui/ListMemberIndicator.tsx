import { HStack, Skeleton, Text } from '@chakra-ui/react';

import { MemberAvatarGroup } from './MemberAvatarGroup';
import { useMembers } from './useSharingData';

export interface ListMemberIndicatorProps {
  readonly listId: string;
}

/** Compact sharing signal for the list header. The members page remains the management surface. */
export function ListMemberIndicator({ listId }: ListMemberIndicatorProps) {
  const members = useMembers(listId);

  if (members.loading) {
    return <Skeleton aria-label="Carregando membros" height="8" width="24" />;
  }
  if (members.error !== null || members.value.length <= 1) return null;

  return (
    <HStack gap="2">
      <MemberAvatarGroup maximumVisible={3} members={members.value} />
      <Text color="app.muted" fontSize="sm">
        {members.value.length} pessoas
      </Text>
    </HStack>
  );
}
