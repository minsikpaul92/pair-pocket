"use client";

import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import type { EventHandler, ReactNode, SyntheticEvent } from "react";

export interface GridItem {
  id: string;
  half?: boolean;
  node: ReactNode;
}

interface Props {
  items: GridItem[];
  handleLabel: string;
  onReorder: (orderedIds: string[]) => void;
}

type Handlers = Partial<
  Record<"onMouseDown" | "onTouchStart" | "onKeyDown", EventHandler<SyntheticEvent>>
>;

function SortableCard({
  item,
  handleLabel,
}: {
  item: GridItem;
  handleLabel: string;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id });
  const { onMouseDown, onTouchStart, onKeyDown } = (listeners ?? {}) as Handlers;

  return (
    <div
      ref={setNodeRef}
      // Touch: long-press anywhere on the card picks it up. Mouse: grip only.
      onTouchStart={onTouchStart}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        WebkitTouchCallout: "none",
      }}
      className={`relative min-w-0 select-none ${
        item.half ? "col-span-1" : "col-span-2"
      } ${isDragging ? "z-20 opacity-90 shadow-xl" : ""}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        onMouseDown={onMouseDown}
        onKeyDown={onKeyDown}
        aria-label={handleLabel}
        title={handleLabel}
        className="absolute -right-2 -top-2 z-10 flex h-6 w-6 cursor-grab items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 dark:text-gray-400 shadow-xs hover:text-gray-700 dark:hover:text-gray-200 active:cursor-grabbing dark:border-gray-700 dark:bg-gray-900"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </button>
      {item.node}
    </div>
  );
}

export default function SortableCardGrid({
  items,
  handleLabel,
  onReorder,
}: Props) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 350, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );
  const ids = items.map((i) => i.id);

  function handleDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder(arrayMove(ids, from, to));
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={ids} strategy={rectSortingStrategy}>
        <div className="grid grid-cols-2 gap-3">
          {items.map((item) => (
            <SortableCard
              key={item.id}
              item={item}
              handleLabel={handleLabel}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
