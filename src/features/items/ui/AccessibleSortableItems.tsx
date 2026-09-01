import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { IconButton } from '@chakra-ui/react';
import { GripVertical } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';

import type { ListItem } from '@/shared/types';

export interface AccessibleSortableItemsProps {
  readonly items: readonly ListItem[];
  readonly disabled?: boolean;
  readonly onReorder: (orderedItemIds: readonly string[]) => void;
  readonly children: (item: ListItem, index: number, handle: ReactNode) => ReactNode;
}

interface SortableItemProps {
  readonly item: ListItem;
  readonly index: number;
  readonly disabled: boolean;
  readonly children: AccessibleSortableItemsProps['children'];
}

function transformStyle(
  transform: { x: number; y: number; scaleX: number; scaleY: number } | null,
) {
  if (transform === null) return undefined;
  return `translate3d(${String(Math.round(transform.x))}px, ${String(
    Math.round(transform.y),
  )}px, 0) scaleX(${String(transform.scaleX)}) scaleY(${String(transform.scaleY)})`;
}

function SortableItem({ children, disabled, index, item }: SortableItemProps) {
  const {
    attributes,
    isDragging,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
  } = useSortable({ id: item.id, disabled });
  const style: CSSProperties = {
    position: 'relative',
    zIndex: isDragging ? 2 : undefined,
    opacity: isDragging ? 0.72 : undefined,
    transform: transformStyle(transform),
    transition,
  };
  const handle = (
    <IconButton
      {...attributes}
      {...listeners}
      aria-label={`Reordenar ${item.name}`}
      cursor={disabled ? 'default' : 'grab'}
      disabled={disabled}
      ref={setActivatorNodeRef}
      size="sm"
      touchAction="none"
      variant="ghost"
    >
      <GripVertical />
    </IconButton>
  );
  return (
    <div ref={setNodeRef} style={style}>
      {children(item, index, handle)}
    </div>
  );
}

export function AccessibleSortableItems({
  children,
  disabled = false,
  items,
  onReorder,
}: AccessibleSortableItemsProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map((item) => item.id);
  const labels = new Map(items.map((item) => [item.id, item.name]));

  const finish = ({ active, over }: DragEndEvent) => {
    if (over === null || active.id === over.id) return;
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    onReorder(arrayMove([...ids], oldIndex, newIndex));
  };

  return (
    <DndContext
      accessibility={{
        screenReaderInstructions: {
          draggable:
            'Para mover, pressione espaço. Use as setas para escolher a posição e espaço novamente para soltar. Escape cancela.',
        },
        announcements: {
          onDragStart: ({ active }) => `Movendo ${labels.get(String(active.id)) ?? 'item'}.`,
          onDragOver: ({ active, over }) =>
            over === null
              ? undefined
              : `${labels.get(String(active.id)) ?? 'Item'} sobre ${labels.get(String(over.id)) ?? 'outra posição'}.`,
          onDragEnd: ({ active, over }) =>
            over === null
              ? 'Movimento cancelado.'
              : `${labels.get(String(active.id)) ?? 'Item'} movido para a nova posição.`,
          onDragCancel: () => 'Movimento cancelado.',
        },
      }}
      collisionDetection={closestCenter}
      onDragEnd={finish}
      sensors={sensors}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {items.map((item, index) => (
          <SortableItem
            children={children}
            disabled={disabled}
            index={index}
            item={item}
            key={item.id}
          />
        ))}
      </SortableContext>
    </DndContext>
  );
}
