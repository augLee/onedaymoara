"use client";

import { useId, useOptimistic, type ReactNode, type HTMLAttributes } from "react";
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

type Row = (task: Task, handle?: ReactNode, press?: HTMLAttributes<HTMLButtonElement>) => ReactNode;

function SortableRow({ task, render, disabled }: { task: Task; render: Row; disabled: boolean }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } =
    useSortable({ id: task.id, disabled });
  const handle = (
    <button
      type="button"
      className="task-grip"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      disabled={disabled}
      aria-label={task.title + " 순서 변경"}
      title="길게 눌러 순서 변경"
    >
      <svg aria-hidden="true" width="16" height="20" viewBox="0 0 16 20" fill="currentColor">
        {[4, 10, 16].map((y) => (
          <g key={y}>
            <circle cx="5" cy={y} r="1.6" />
            <circle cx="11" cy={y} r="1.6" />
          </g>
        ))}
      </svg>
    </button>
  );
  return (
    <li
      ref={setNodeRef}
      className={"task-record" + (isDragging ? " dragging" : "")}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      {render(task, handle, {
        onMouseDown: (e) => listeners?.onMouseDown(e),
        onTouchStart: (e) => listeners?.onTouchStart(e),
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
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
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
          draggable: "스페이스로 선택한 뒤 위아래 방향키로 옮기고 스페이스로 놓으세요. Esc로 취소합니다.",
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
