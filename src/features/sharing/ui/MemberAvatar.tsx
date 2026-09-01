import { Avatar } from '@chakra-ui/react';

import { initialsForName } from '../domain';

export interface MemberAvatarProps {
  readonly name: string;
  readonly photoURL?: string | null;
  readonly size?: 'xs' | 'sm' | 'md' | 'lg';
}

export function MemberAvatar({ name, photoURL, size = 'sm' }: MemberAvatarProps) {
  return (
    <Avatar.Root aria-label={name} size={size}>
      <Avatar.Fallback>{initialsForName(name)}</Avatar.Fallback>
      {photoURL ? <Avatar.Image alt="" referrerPolicy="no-referrer" src={photoURL} /> : null}
    </Avatar.Root>
  );
}
