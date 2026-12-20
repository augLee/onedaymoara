"use client";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { tasksForList, taskLists, type TaskList } from "../lib/task-lists";
import { addDays } from "../lib/calendar";
import type { Task } from "../lib/records";
import { changeRecord } from "./editor";

export function taskStart(list: TaskList, today: string) {
  return list === "today" ? today : list === "upcoming" ? addDays(today, 1) : list === "someday" ? "someday" : null;
}

export function TaskWorkspace({
  tasks,
  today,
  list,
  select,
  render,
  project,
  chooseProject,
  error,
}: {
  tasks: Task[];
  today: string;
  list: TaskList;
  select: (list: TaskList) => void;
  render: (tasks: Task[]) => ReactNode;
  project: string;
  chooseProject: (name: string) => void;
  error: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const projects = [...new Set(tasks.map((t) => t.project).filter(Boolean))].sort();
  const scoped = project ? tasks.filter((t) => t.project === project) : tasks;
  const visible = tasksForList(scoped, list, today).filter((task) =>
    [task.title, task.project, task.memo, ...task.checklist.map((c) => c.title)]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  const when = taskStart(list, today);
  return (
    <div className="task-sections">
      <div className="task-filters" role="group" aria-label="할 일 보기">
        {(Object.keys(taskLists) as TaskList[]).map((key) => (
          <button
            key={key}
            aria-pressed={list === key}
            onClick={() => {
              select(key);
              if (key === "inbox") chooseProject("");
              setQuery("");
            }}
          >
            {taskLists[key]}
            <small>{tasksForList(key === "inbox" ? tasks : scoped, key, today).length}</small>
          </button>
        ))}
      </div>
      <section className="collection-panel" aria-labelledby="open-tasks">
        <div className="task-tools">
          <h2 id="open-tasks">{taskLists[list]}</h2>
          <select
            aria-label="프로젝트 필터"
            value={project}
            onChange={(e) => {
              chooseProject(e.target.value);
              if (list === "inbox") select("all");
            }}
          >
            <option value="">모든 프로젝트</option>
            {[...new Set([...projects, project])].filter(Boolean).map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          <input
            type="search"
            aria-label="할 일 검색"
            placeholder="할 일 검색"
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
                await changeRecord("POST", { kind: "task", title, when, due: null, project, completed: false });
                form.reset();
                setQuery("");
                router.refresh();
              } catch (err) {
                setFailure(err instanceof Error ? err.message : "저장 실패");
              } finally {
                setBusy(false);
              }
            }}
          >
            <input
              name="title"
              required
              maxLength={120}
              readOnly={busy}
              aria-label="할 일 빠른 입력"
              placeholder={list === "upcoming" ? "내일 시작할 일 입력" : taskLists[list] + "에 할 일 추가"}
            />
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
          render(visible)
        ) : (
          <p className="empty">{query ? "검색 결과가 없습니다." : "이 목록에 할 일이 없습니다."}</p>
        )}
      </section>
    </div>
  );
}
