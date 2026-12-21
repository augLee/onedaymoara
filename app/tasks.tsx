"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { TaskTitle } from "./task-title";
import { groupTasks, tasksForList, taskLists, type TaskList } from "../lib/task-lists";
import { addDays } from "../lib/calendar";
import type { Task } from "../lib/records";
import { changeRecord } from "./editor";

export function taskStart(list: TaskList, today: string) {
  return list === "today"
    ? today
    : list === "upcoming"
      ? addDays(today, 1)
      : list === "someday"
        ? "someday"
        : null;
}

export function TaskWorkspace({
  tasks,
  today,
  list,
  select,
  render,
  error,
}: {
  tasks: Task[];
  today: string;
  list: TaskList;
  select: (list: TaskList) => void;
  render: (tasks: Task[]) => ReactNode;
  error: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [when, setWhen] = useState(taskStart(list, today));
  const [due, setDue] = useState("");
  const searching = !!query.trim();
  const visible = searching
    ? tasks.filter((task) =>
        [task.title, task.project, task.memo, ...task.checklist.map((c) => c.title)]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase().trim()),
      )
    : tasksForList(tasks, list, today);
  const groups = groupTasks(visible, searching ? "all" : list, today);
  const tomorrow = addDays(today, 1);
  return (
    <div className="task-sections">
      <div className="task-filters" role="group" aria-label="할 일 보기">
        {(Object.keys(taskLists) as TaskList[]).map((key) => (
          <button
            key={key}
            aria-pressed={!searching && list === key}
            onClick={() => {
              select(key);
              setWhen(taskStart(key, today));
              setDue("");
              setQuery("");
            }}
          >
            {taskLists[key]}
            <small>{tasksForList(tasks, key, today).length}</small>
          </button>
        ))}
      </div>
      <section className="collection-panel" aria-labelledby="open-tasks">
        <div className="task-tools">
          <h2 id="open-tasks">{searching ? "검색 결과 · " + visible.length + "건" : taskLists[list]}</h2>
          <input
            type="search"
            aria-label="할 일 검색"
            placeholder="완료 포함 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {list !== "completed" && (
          <form
            className="quick-task"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const title = String(new FormData(form).get("title") ?? "").trim();
              if (!title || busy) return;
              setBusy(true);
              setFailure("");
              try {
                const response = await changeRecord("POST", {
                  kind: "task",
                  title,
                  when,
                  due: due || null,
                  completed: false,
                });
                const destination = tasksForList([await response.json()], list, today).length ? list : "all";
                select(destination);
                setWhen(taskStart(destination, today));
                setDue("");
                form.reset();
                const field = form.querySelector("textarea");
                if (field) field.style.height = "auto";
                setQuery("");
                router.refresh();
              } catch (err) {
                setFailure(err instanceof Error ? err.message : "저장 실패");
              } finally {
                setBusy(false);
              }
            }}
          >
            <TaskTitle readOnly={busy} aria-label="할 일 빠른 입력" placeholder="할 일을 입력하세요" />
            <fieldset className="quick-dates" disabled={busy}>
              <legend className="sr-only">시작일 선택</legend>
              {[
                [today, "오늘"],
                [tomorrow, "내일"],
                ["someday", "언젠가"],
              ].map(([value, label]) => (
                <button
                  key={value}
                  aria-label={"시작일 " + label}
                  type="button"
                  aria-pressed={when === value}
                  onClick={() => setWhen(when === value ? null : value)}
                >
                  {label}
                </button>
              ))}
              <label>
                시작
                <input
                  aria-label="빠른 입력 시작일"
                  type="date"
                  value={when === "someday" ? "" : (when ?? "")}
                  onChange={(e) => setWhen(e.target.value || null)}
                />
              </label>
              <label>
                마감
                <input
                  aria-label="빠른 입력 마감일"
                  type="date"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </label>
            </fieldset>
            <button className="primary-button" disabled={busy}>
              추가
            </button>
          </form>
        )}
        {(error || failure) && (
          <p role="alert" className="form-error">
            {failure || error}
          </p>
        )}
        {visible.length ? (
          groups.map(([day, items]) => (
            <section className="task-day" key={day}>
              <h3>
                {day === today ? "오늘 · " : day === tomorrow ? "내일 · " : ""}
                {day} <small>{items.length}</small>
              </h3>
              {render(items)}
            </section>
          ))
        ) : (
          <p className="empty">{query ? "검색 결과가 없습니다." : "이 목록에 할 일이 없습니다."}</p>
        )}
      </section>
    </div>
  );
}
