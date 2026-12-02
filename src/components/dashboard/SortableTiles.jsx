import React from "react"
import { DndContext, closestCenter, MouseSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core"
import { SortableContext, useSortable, arrayMove, rectSortingStrategy, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"

export const tileKey = (s) => s.containerName || s.name || s.id

function Item({ id, children }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, touchAction: "manipulation" }}
      className={`relative rounded-xl ring-1 ring-primary/40 ${isDragging ? "z-30 opacity-80 shadow-lg" : ""}`}
    >
      {children}
      <div {...attributes} {...listeners} aria-label="Drag to move" className="absolute inset-0 z-20 cursor-grab touch-none active:cursor-grabbing" />
    </div>
  )
}

// One group of tiles that can be dragged into a new order. `onMove` gets the new list of keys.
export function SortableTiles({ items, render, list, onMove }) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
  )
  const ids = items.map(tileKey)
  const onEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return
    onMove(arrayMove(ids, ids.indexOf(active.id), ids.indexOf(over.id)))
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onEnd}>
      <SortableContext items={ids} strategy={list ? verticalListSortingStrategy : rectSortingStrategy}>
        {items.map((s) => <Item key={tileKey(s)} id={tileKey(s)}>{render(s)}</Item>)}
      </SortableContext>
    </DndContext>
  )
}
