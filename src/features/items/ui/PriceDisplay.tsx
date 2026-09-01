import { HStack, Text, VisuallyHidden } from '@chakra-ui/react';

import type { ListItem } from '@/shared/types';
import { formatCurrency } from '@/shared/utils';

import { getDisplayItemPrice } from '../domain';

export interface PriceDisplayProps {
  readonly item: ListItem;
  readonly compact?: boolean;
}

export function PriceDisplay({ compact = false, item }: PriceDisplayProps) {
  const price = getDisplayItemPrice(item);
  if (price === null) {
    return (
      <Text aria-label="Preço não informado" color="app.muted" fontSize={compact ? 'sm' : 'md'}>
        —
      </Text>
    );
  }

  const estimated = price.kind === 'estimated';
  return (
    <HStack gap="1" whiteSpace="nowrap">
      <Text color={estimated ? 'app.muted' : 'app.text'} fontSize={compact ? 'sm' : 'md'}>
        {estimated ? '~ ' : ''}
        {formatCurrency(price.cents)}
      </Text>
      <VisuallyHidden>{estimated ? 'Preço total estimado' : 'Preço total pago'}</VisuallyHidden>
    </HStack>
  );
}
