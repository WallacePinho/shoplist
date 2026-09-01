import {
  Badge,
  Box,
  Flex,
  HStack,
  Link as ChakraLink,
  Progress,
  Stack,
  Text,
} from '@chakra-ui/react';
import { Gift, Heart, Home, ListChecks, ShoppingCart, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';

import type { ListType } from '@/shared/types';
import { formatCurrency } from '@/shared/utils';

import { getListTypeDefinition, type ListSummary } from '../domain';

const LIST_TYPE_ICONS: Readonly<Record<ListType, LucideIcon>> = Object.freeze({
  shopping: ShoppingCart,
  wishlist: Heart,
  gift: Gift,
  home: Home,
  generic: ListChecks,
});

const STATUS_LABELS = Object.freeze({
  active: 'Ativa',
  completed: 'Concluída',
  archived: 'Arquivada',
});

export interface ListCardProps {
  readonly list: ListSummary;
}

export function ListCard({ list }: ListCardProps) {
  const definition = getListTypeDefinition(list.type);
  const ListIcon = LIST_TYPE_ICONS[list.type];
  const completedCount = list.completedItemCount ?? 0;
  const itemCount = list.itemCount ?? 0;
  const completionPercentage = itemCount === 0 ? 0 : Math.round((completedCount / itemCount) * 100);

  return (
    <ChakraLink
      asChild
      bg="app.surface"
      borderColor="app.border"
      borderRadius="panel"
      borderWidth="1px"
      color="app.text"
      display="block"
      minH="10rem"
      p={{ base: '4', md: '5' }}
      shadow="panel"
      textDecoration="none"
      transition="border-color 120ms ease, transform 120ms ease, box-shadow 120ms ease"
      _focusVisible={{ outline: '2px solid', outlineColor: 'app.focusRing', outlineOffset: '2px' }}
      _hover={{
        borderColor: 'app.borderStrong',
        shadow: 'md',
        textDecoration: 'none',
        transform: 'translateY(-1px)',
      }}
    >
      <RouterLink to={`/app/lists/${list.id}`} aria-label={`Abrir lista ${list.name}`}>
        <Stack gap="4" height="full" justify="space-between">
          <Stack gap="3">
            <Flex align="flex-start" gap="3" justify="space-between">
              <Flex
                align="center"
                bg="app.accentSubtle"
                borderRadius="control"
                color="app.accent"
                flexShrink="0"
                height="10"
                justify="center"
                width="10"
              >
                <ListIcon aria-hidden="true" size={20} />
              </Flex>
              <HStack gap="2" justify="flex-end" wrap="wrap">
                {list.duplicationState === 'copying' ? (
                  <Badge colorPalette="orange" variant="subtle">
                    Cópia {list.duplicationItemsCopied ?? 0}/
                    {list.duplicationExpectedItemCount ?? 0}
                  </Badge>
                ) : null}
                {list.memberCount !== undefined && list.memberCount > 1 ? (
                  <Badge colorPalette="purple" variant="subtle">
                    <Users aria-hidden="true" size={13} />
                    {list.memberCount}
                  </Badge>
                ) : null}
                {list.status !== 'active' ? (
                  <Badge
                    colorPalette={list.status === 'archived' ? 'gray' : 'teal'}
                    variant="subtle"
                  >
                    {STATUS_LABELS[list.status]}
                  </Badge>
                ) : null}
              </HStack>
            </Flex>

            <Box minW="0">
              <Text fontSize="lg" fontWeight="semibold" lineClamp="2">
                {list.name}
              </Text>
              <Text color="app.muted" fontSize="sm" mt="1">
                {definition.shortLabel}
                {list.categoryNameSnapshot ? ` · ${list.categoryNameSnapshot}` : ''}
              </Text>
            </Box>
          </Stack>

          <Stack gap="2">
            {itemCount > 0 ? (
              <>
                <Flex color="app.muted" fontSize="sm" justify="space-between">
                  <Text>
                    {completedCount} de {itemCount} itens
                  </Text>
                  <Text>{completionPercentage}%</Text>
                </Flex>
                <Progress.Root
                  aria-label={`${completionPercentage}% dos itens concluídos`}
                  colorPalette="teal"
                  max={100}
                  size="xs"
                  value={completionPercentage}
                >
                  <Progress.Track>
                    <Progress.Range />
                  </Progress.Track>
                </Progress.Root>
              </>
            ) : (
              <Text color="app.muted" fontSize="sm">
                Nenhum item ainda
              </Text>
            )}
            {list.budgetCents != null ? (
              <Text color="app.muted" fontSize="sm">
                Orçamento:{' '}
                <Text as="span" color="app.text" fontWeight="medium">
                  {formatCurrency(list.budgetCents)}
                </Text>
              </Text>
            ) : null}
            {list.estimatedTotalCents !== undefined ? (
              <Text color="app.muted" fontSize="sm">
                Estimado:{' '}
                <Text as="span" color="app.text" fontWeight="medium">
                  {formatCurrency(list.estimatedTotalCents)}
                </Text>
              </Text>
            ) : null}
          </Stack>
        </Stack>
      </RouterLink>
    </ChakraLink>
  );
}
