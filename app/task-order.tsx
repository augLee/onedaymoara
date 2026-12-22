"use client";

import { useId, useOptimistic, type ReactNode, type ComponentPropsWithRef } from "react";
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type Announcements,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Task } from "../lib/records";

type Row = (task: Task, press?: ComponentPropsWithRef<"button">) => ReactNode;

function SortableRow({ task, render, disabled }: { task: Task; render: Row; disabled: boolean }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } =
    useSortable({ id: task.id, disabled });
  return (
    <li
      ref={setNodeRef}
      className={"task-record" + (isDragging ? " dragging" : "")}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      {render(task, {
        ref: setActivatorNodeRef,
        ...attributes,
        ...listeners,
      })}
    </li>
  );
}

const hold = { activationConstraint: { delay: 350, tolerance: 8 } };
const announcements: Announcements = {
  onDragStart: () => "할 일을 선택했습니다.",
  onDragOver: ({ over }) => (over ? `${over.data.current?.sortable.index + 1}번째 위치` : "목록 밖입니다."),
  onDragEnd: ({ over }) => (over ? "할 일을 놓았습니다." : "이동을 취소했습니다."),
  onDragCancel: () => "이동을 취소했습니다.",
};

export function TaskRows({
  tasks,
  disabled,
  save,
  children,
}: {
  tasks: Task[];
  disabled: boolean;
  save?: (tasks: Task[], show: () => void) => void;
  children: Row;
}) {
  const id = useId();
  const [rows, show] = useOptimistic(tasks);
  const sensors = useSensors(
    useSensor(MouseSensor, hold),
    useSensor(TouchSensor, hold),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter", "Tab"] },
    }),
  );
  if (!save || tasks.length < 2)
    return (
      <ul className="item-list">
        {tasks.map((task) => (
          <li className="task-record" key={task.id}>
            {children(task)}
          </li>
        ))}
      </ul>
    );
  return (
    <DndContext
      id={id}
      sensors={sensors}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable: "Enter로 상세 내용을 열고 닫습니다. 스페이스로 선택한 뒤 위아래 방향키로 옮기고 스페이스로 놓으세요. Esc로 취소합니다.",
        },
      }}
      onDragEnd={({ active, over }) => {
        if (disabled || !over || active.id === over.id) return;
        const from = rows.findIndex((t) => t.id === active.id),
          to = rows.findIndex((t) => t.id === over.id);
        if (from < 0 || to < 0) return;
        const next = arrayMove(rows, from, to);
        save(next.slice(Math.min(from, to), Math.max(from, to) + 1), () => show(next));
      }}
    >
      <SortableContext items={rows} strategy={verticalListSortingStrategy}>
        <ul className="item-list">
          {rows.map((task) => (
            <SortableRow key={task.id} task={task} render={children} disabled={disabled} />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}
