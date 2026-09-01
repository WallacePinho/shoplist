import { Badge } from '@chakra-ui/react';

import type { Priority } from '@/shared/types';

import { ITEM_PRIORITY_LABELS } from '../domain';

const priorityPalette = {
  low: 'gray',
  medium: 'orange',
  high: 'red',
} as const satisfies Record<Priority, string>;

export function PriorityBadge({ priority }: { readonly priority: Priority }) {
  return (
    <Badge colorPalette={priorityPalette[priority]} variant="subtle">
      Prioridade {ITEM_PRIORITY_LABELS[priority].toLocaleLowerCase('pt-BR')}
    </Badge>
  );
}
