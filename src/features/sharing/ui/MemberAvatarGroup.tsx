import { AvatarGroup } from '@chakra-ui/react';

import type { ListMember } from '@/shared/types';

import { memberDisplayName } from '../domain';
import { MemberAvatar } from './MemberAvatar';

export interface MemberAvatarGroupProps {
  readonly members: readonly ListMember[];
  readonly maximumVisible?: number;
}

export function MemberAvatarGroup({ members, maximumVisible = 4 }: MemberAvatarGroupProps) {
  const visible = members.slice(0, maximumVisible);
  const hiddenCount = Math.max(0, members.length - visible.length);
  const accessibleNames = members.map(memberDisplayName).join(', ');

  return (
    <AvatarGroup aria-label={`Compartilhada com ${accessibleNames}`} size="sm">
      {visible.map((member) => (
        <MemberAvatar
          key={member.uid}
          name={memberDisplayName(member)}
          photoURL={member.photoURLSnapshot}
          size="sm"
        />
      ))}
      {hiddenCount > 0 ? (
        <MemberAvatar name={`Mais ${hiddenCount}`} photoURL={null} size="sm" />
      ) : null}
    </AvatarGroup>
  );
}
