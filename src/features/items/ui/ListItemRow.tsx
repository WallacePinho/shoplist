import {
  Badge,
  Box,
  Button,
  Checkbox,
  Flex,
  HStack,
  IconButton,
  Stack,
  Text,
} from '@chakra-ui/react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  GripVertical,
  Link2,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { ReactNode } from 'react';

import type { ListItem } from '@/shared/types';
import { formatDatePtBr, formatQuantity } from '@/shared/utils';
import { getTrashDaysRemaining } from '@/features/lists/domain';

import { WISHLIST_STATUS_LABELS } from '../domain';
import { PriceDisplay } from './PriceDisplay';
import { PriorityBadge } from './PriorityBadge';

export interface ListItemRowProps {
  readonly item: ListItem;
  readonly editable: boolean;
  readonly busy?: boolean;
  readonly manualOrder?: boolean;
  readonly canMoveUp?: boolean;
  readonly canMoveDown?: boolean;
  readonly dragHandle?: ReactNode;
  readonly onToggle: (item: ListItem) => void;
  readonly onOpen: (item: ListItem) => void;
  readonly onDelete: (item: ListItem) => void;
  readonly onRestore?: (item: ListItem) => void;
  readonly onMove?: (item: ListItem, direction: 'up' | 'down') => void;
}

function itemMetadata(item: ListItem): string {
  const values: string[] = [];
  if (item.quantity != null) {
    values.push(`${formatQuantity(item.quantity)}${item.unit ? ` ${item.unit.abbreviation}` : ''}`);
  } else if (item.unit) {
    values.push(item.unit.abbreviation);
  }
  if (item.categoryNameSnapshot) values.push(item.categoryNameSnapshot);
  if (item.targetPerson) values.push(`Para ${item.targetPerson}`);
  if (item.storeNameSnapshot) values.push(item.storeNameSnapshot);
  if (item.deletedAt != null) {
    const days = getTrashDaysRemaining(item.deletedAt);
    values.push(
      `Removido em ${formatDatePtBr(item.deletedAt)} · ${days} ${days === 1 ? 'dia restante' : 'dias restantes'}`,
    );
  }
  return values.join(' · ');
}

export function ListItemRow({
  busy = false,
  canMoveDown = false,
  canMoveUp = false,
  dragHandle,
  editable,
  item,
  manualOrder = false,
  onDelete,
  onMove,
  onOpen,
  onRestore,
  onToggle,
}: ListItemRowProps) {
  const deleted = item.deletedAt != null;
  const metadata = itemMetadata(item);

  return (
    <Flex
      align="center"
      bg="app.surface"
      borderBottomColor="app.border"
      borderBottomWidth="1px"
      gap="2"
      minH="4.5rem"
      opacity={item.completed || deleted ? 0.72 : 1}
      px={{ base: '2', md: '3' }}
      py="2"
    >
      {manualOrder && editable && !deleted
        ? (dragHandle ?? (
            <Box aria-hidden="true" color="app.muted" p="2">
              <GripVertical size={18} />
            </Box>
          ))
        : null}

      {!deleted ? (
        <Checkbox.Root
          aria-label={`${item.completed ? 'Reabrir' : 'Concluir'} ${item.name}`}
          checked={item.completed}
          colorPalette="teal"
          disabled={!editable || busy}
          onCheckedChange={() => onToggle(item)}
          size="lg"
        >
          <Checkbox.HiddenInput />
          <Checkbox.Control>
            <Checkbox.Indicator />
          </Checkbox.Control>
        </Checkbox.Root>
      ) : (
        <RotateCcw aria-hidden="true" color="currentColor" size={20} />
      )}

      <Button
        alignItems="stretch"
        flex="1"
        height="auto"
        justifyContent="flex-start"
        minW="0"
        onClick={() => onOpen(item)}
        px="2"
        py="1"
        textAlign="left"
        variant="ghost"
        whiteSpace="normal"
      >
        <Stack align="stretch" flex="1" gap="1" minW="0">
          <Flex align="start" gap="2" justify="space-between">
            <Text
              fontWeight="semibold"
              lineClamp={2}
              textDecoration={item.completed ? 'line-through' : 'none'}
            >
              {item.name}
            </Text>
            <PriceDisplay compact item={item} />
          </Flex>
          {metadata.length > 0 ? (
            <Text color="app.muted" fontSize="sm" lineClamp={1}>
              {metadata}
            </Text>
          ) : null}
          <HStack gap="1.5" minW="0" overflow="hidden">
            {item.priority ? <PriorityBadge priority={item.priority} /> : null}
            {item.wishlistStatus ? (
              <Badge variant="subtle">{WISHLIST_STATUS_LABELS[item.wishlistStatus]}</Badge>
            ) : null}
            {(item.tags ?? []).slice(0, 2).map((tag) => (
              <Badge
                key={tag}
                maxW="8rem"
                overflow="hidden"
                textOverflow="ellipsis"
                variant="outline"
              >
                {tag}
              </Badge>
            ))}
            {(item.links?.length ?? 0) > 0 ? (
              <HStack color="app.muted" fontSize="xs" gap="1">
                <Link2 aria-hidden="true" size={13} /> {item.links?.length}
              </HStack>
            ) : null}
          </HStack>
        </Stack>
        <ChevronRight aria-hidden="true" size={18} />
      </Button>

      {manualOrder && editable && !deleted ? (
        <Stack gap="0">
          <IconButton
            aria-label={`Mover ${item.name} para cima`}
            disabled={!canMoveUp || busy}
            onClick={() => onMove?.(item, 'up')}
            size="xs"
            variant="ghost"
          >
            <ArrowUp />
          </IconButton>
          <IconButton
            aria-label={`Mover ${item.name} para baixo`}
            disabled={!canMoveDown || busy}
            onClick={() => onMove?.(item, 'down')}
            size="xs"
            variant="ghost"
          >
            <ArrowDown />
          </IconButton>
        </Stack>
      ) : null}

      {editable ? (
        deleted && onRestore ? (
          <Button loading={busy} onClick={() => onRestore(item)} size="sm" variant="outline">
            Restaurar
          </Button>
        ) : (
          <IconButton
            aria-label={`Remover ${item.name}`}
            colorPalette="red"
            disabled={busy}
            onClick={() => onDelete(item)}
            size="sm"
            variant="ghost"
          >
            <Trash2 />
          </IconButton>
        )
      ) : null}
    </Flex>
  );
}
