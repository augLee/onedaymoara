"use client";

import { type CSSProperties } from "react";
import { palette, type Colors } from "../lib/colors";
import { ColorPicker } from "./colors";
import { TaskWorkspace, taskStart } from "./tasks";
import { Account } from "./account";
import type { Scope } from "../lib/records";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { addDays, isDate, moveMonth } from "../lib/calendar";
import { holidayOn } from "../lib/holidays";
import {
  eventPeriod,
  eventsOn,
  repeatLabels,
  type Event as CalendarEvent,
  type RecordItem,
  type Records,
  type Task,
  type View,
} from "../lib/records";
import { type TaskList } from "../lib/task-lists";
import { changeRecord, Editor, type EditTarget } from "./editor";

const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
const navigation: { view: View; name: string; icon: string }[] = [
  { view: "calendar", name: "캘린더", icon: "▦" },
  { view: "tasks", name: "할 일", icon: "☑" },
  { view: "notes", name: "메모장", icon: "▱" },
];

function baseHref(date: string, view: View = "calendar") {
  return `/?date=${date}${view === "calendar" ? "" : `&view=${view}`}`;
}

function dateLabel(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const weekday = weekdays[new Date(date + "T00:00:00Z").getUTCDay()];
  return { month: `${year}년 ${month}월`, day: `${month}월 ${day}일`, weekday: `${weekday}요일` };
}

export function Planner({
  colors,
  initialList,
  date,
  today,
  view,
  records,
  scope,
  name,
  active,
  partner,
  mail,
}: {
  colors: Colors;
  initialList: TaskList;
  scope: Scope;
  name: string;
  active: boolean;
  partner?: boolean | null;
  mail?: EditTarget["mail"];
  date: string;
  today: string;
  view: Exclude<View, "inbox">;
  records: Records;
}) {
  const shared = scope === "shared";
  const href = (date: string, view: View = "calendar") => baseHref(date, view) + "&scope=" + scope;
  const router = useRouter();
  const [target, setTarget] = useState<EditTarget | null>(null);
  const [taskView, setTaskView] = useState<TaskList>(initialList);
  const [project, setProject] = useState("");
  const [preview, setPreview] = useState<Colors | null>(null);
  const current = preview ?? colors;
  const eventColor = (event: CalendarEvent) =>
    palette[event.color ?? (event.shared ? current.shared : current.personal)][1];
  const style = {
    "--private": palette[current.personal][1],
    "--shared": palette[current.shared][1],
  } as CSSProperties;
  const [toggleError, setToggleError] = useState("");
  const [isToggling, startToggle] = useTransition();
  const [completion, showCompletion] = useOptimistic<{ id: string; completed: boolean } | null>(null);
  const month = date.slice(0, 7);
  const first = moveMonth(date, 0);
  const previous = moveMonth(date, -1);
  const next = moveMonth(date, 1);
  const offset = new Date(first + "T00:00:00Z").getUTCDay();
  const last = Number(addDays(next, -1).slice(-2));
  const days = Array.from({ length: Math.ceil((offset + last) / 7) * 7 }, (_, index) =>
    addDays(first, index - offset),
  );

  useEffect(() => {
    if (target) return;
    function quickAdd(e: KeyboardEvent) {
      if (
        document.querySelector("dialog[open]") ||
        e.key.toLowerCase() !== "n" ||
        e.isComposing ||
        e.repeat ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        (e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]"))
      )
        return;
      e.preventDefault();
      setTarget({ kind: view === "tasks" ? "task" : view === "notes" ? "note" : "event" });
    }
    window.addEventListener("keydown", quickAdd);
    return () => window.removeEventListener("keydown", quickAdd);
  }, [view, target]);
  const label = dateLabel(date);
  const holiday = holidayOn(date);
  const dailyEvents = eventsOn(records.events, date);
  const dailyTasks = records.tasks.filter((task) => task.due === date);

  const journal = records.journals.find((record) => record.date === date);

  function edit(item: RecordItem) {
    setTarget({ kind: item.kind, item });
  }

  function updateTask(task: Task, change: Pick<Task, "when"> | Pick<Task, "completed">) {
    setToggleError("");
    startToggle(async () => {
      if ("completed" in change) showCompletion({ id: task.id, completed: change.completed });
      try {
        await changeRecord("PUT", { ...task, ...change });
        startToggle(() => router.refresh());
      } catch (failure) {
        setToggleError(failure instanceof Error ? failure.message : "할 일을 변경하지 못했습니다.");
      }
    });
  }

  function taskList(tasks: Task[]) {
    return (
      <ul className="item-list">
        {tasks.map((task) => {
          const completed = completion?.id === task.id ? completion.completed : task.completed;
          return (
            <li className="item-row" key={task.id}>
              <input
                className="task-check"
                aria-label={`${task.title} 완료`}
                type="checkbox"
                checked={completed}
                disabled={isToggling}
                onChange={() => updateTask(task, { completed: !task.completed })}
              />
              <button className={`item-text ${completed ? "completed" : ""}`} onClick={() => edit(task)}>
                <span>{task.title}</span>
                {(task.project || task.checklist.length > 0) && (
                  <span className="item-detail">
                    {[
                      task.project,
                      task.checklist.length
                        ? `체크 ${task.checklist.filter((c) => c.done).length}/${task.checklist.length}`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
                {view === "tasks" && (task.when || task.due) && (
                  <span
                    className={task.due && task.due < today && !completed ? "item-detail overdue" : "item-detail"}
                  >
                    {[
                      task.when === "someday" ? "언젠가" : task.when ? `시작 ${task.when}` : "",
                      task.due === today
                        ? "오늘 마감"
                        : task.due
                          ? `${task.due < today && !completed ? "기한 지남" : "마감"} ${task.due}`
                          : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </button>
              {view === "tasks" && !completed && taskView !== "today" && (!task.when || task.when > today) && (
                <button
                  className="plan-today"
                  disabled={isToggling}
                  aria-label={task.title + " 오늘 시작"}
                  onClick={() => updateTask(task, { when: today })}
                >
                  오늘 시작
                </button>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link className="brand" href={href(today)}>
            <span className="brand-mark" aria-hidden="true" />
            하루모아
          </Link>
          <nav aria-label="주 메뉴">
            {navigation
              .filter((item) => !shared || item.view !== "tasks")
              .map((item) => (
                <Link
                  key={item.view}
                  href={href(date, item.view)}
                  aria-current={view === item.view ? "page" : undefined}
                >
                  <span aria-hidden="true">{item.icon}</span>
                  {item.name}
                </Link>
              ))}
          </nav>
        </div>
      </header>
      <main className="workspace" style={style}>
        <div className="spaces">
          {(["all", "private", "shared"] as const).map(
            (option, i) =>
              (active || option === "private") && (
                <Link
                  key={option}
                  aria-current={scope === option ? "page" : undefined}
                  href={
                    baseHref(date, view === "tasks" && option === "shared" ? "calendar" : view) + "&scope=" + option
                  }
                >
                  {["전체", "내 공간", "우리 공간"][i]}
                </Link>
              ),
          )}
          {mail && (
            <details>
              <summary>메일 · 예시</summary>
              {mail.subject}
              <button onClick={() => setTarget({ kind: "event", mail })}>{date} 나만 보기 일정 만들기</button>
            </details>
          )}
          {view === "calendar" && <ColorPicker colors={colors} preview={setPreview} />}
          <Account name={name} partner={partner} />
        </div>
        {view === "calendar" ? (
          <>
            <h1 className="sr-only">캘린더</h1>
            <div className="calendar-layout">
              <section className="panel calendar-panel" aria-labelledby="calendar-month">
                <div className="month-bar">
                  <h2 id="calendar-month">{label.month}</h2>
                  <div className="month-controls">
                    {isDate(previous) && (
                      <Link className="icon-button" aria-label="이전 달" href={href(previous)}>
                        ‹
                      </Link>
                    )}
                    <Link className="secondary-button today-button" href={href(today)}>
                      오늘
                    </Link>
                    {isDate(next) && (
                      <Link className="icon-button" aria-label="다음 달" href={href(next)}>
                        ›
                      </Link>
                    )}
                  </div>
                  <button
                    className="primary-button"
                    aria-label="＋ 일정 추가"
                    aria-keyshortcuts="N"
                    onClick={() => setTarget({ kind: "event" })}
                  >
                    ＋ 일정 추가
                  </button>
                </div>
                <div className="weekdays">
                  {weekdays.map((day) => (
                    <span key={day}>{day}</span>
                  ))}
                </div>
                <div className="calendar-grid">
                  {days.map((day) => {
                    const inMonth = day.startsWith(month);
                    const dayEvents = inMonth ? eventsOn(records.events, day) : [];
                    const hasTasks = inMonth && records.tasks.some((task) => task.due === day);
                    const hasJournal = inMonth && records.journals.some((record) => record.date === day);
                    const { day: displayDay, weekday } = dateLabel(day);
                    const dayHoliday = holidayOn(day);
                    const description = [
                      dayHoliday,
                      dayEvents.length ? `일정 ${dayEvents.length}건` : "",
                      hasTasks ? "할 일" : "",
                      hasJournal ? "하루 기록" : "",
                    ].filter(Boolean);
                    return (
                      <Link
                        className={`day-cell ${inMonth ? "" : "outside"} ${day === date ? "selected" : ""} ${day === today ? "current" : ""} ${dayHoliday ? "holiday" : ""}`}
                        key={day}
                        href={href(day)}
                        prefetch={false}
                        aria-current={day === date ? "date" : undefined}
                        aria-label={`${displayDay} ${weekday}${description.length ? ", " + description.join(", ") : ""}`}
                      >
                        <span className="day-number">{Number(day.slice(-2))}</span>
                        {dayHoliday && (
                          <span className="holiday-name cell-holiday" title={dayHoliday}>
                            {dayHoliday}
                          </span>
                        )}
                        <span className="cell-dots" aria-hidden="true">
                          {dayEvents.slice(0, 2).map((event) => (
                            <i
                              key={event.id + event.start}
                              className={event.shared ? "mobile-event shared-dot" : "mobile-event event-dot"}
                              style={{ backgroundColor: eventColor(event) }}
                            />
                          ))}
                          {hasTasks && <i className="task-dot" />}
                          {hasJournal && <i className="journal-dot" />}
                        </span>
                        {dayEvents.slice(0, 2).map((event) => (
                          <span
                            key={event.id + event.start}
                            className={`cell-title ${event.shared ? "together" : "personal"}`}
                            style={{ color: eventColor(event) }}
                            title={event.title}
                          >
                            {event.shared ? "우리" : "나"}
                            <span> · {event.title}</span>
                          </span>
                        ))}
                        {dayEvents.length > 2 && <span className="extra-count">+{dayEvents.length - 2}</span>}
                      </Link>
                    );
                  })}
                </div>
                <div className="legend" aria-hidden="true">
                  {!shared && (
                    <span>
                      <i className="event-dot" /> 내 일정
                    </span>
                  )}
                  {scope !== "private" && (
                    <span>
                      <i className="shared-dot" /> 우리 일정
                    </span>
                  )}
                  {!shared && (
                    <>
                      <span>
                        <i className="task-dot" /> 할 일
                      </span>
                      <span>
                        <i className="journal-dot" /> 하루 기록
                      </span>
                    </>
                  )}
                </div>
              </section>
              <aside
                className={shared ? "panel daily-panel shared-only" : "panel daily-panel"}
                aria-labelledby="selected-date"
              >
                <div className="daily-heading">
                  <span className="muted">
                    {label.weekday}
                    {date === today ? " (오늘)" : ""}
                  </span>
                  <h2 id="selected-date">{label.day}</h2>
                  {holiday && <p className="holiday-name">{holiday}</p>}
                </div>
                <section className="daily-section">
                  <div className="section-heading">
                    <h3>
                      <i className={shared ? "shared-dot" : "event-dot"} /> 일정
                    </h3>
                    <button
                      className="icon-button small"
                      aria-label="선택한 날짜에 일정 추가"
                      onClick={() => setTarget({ kind: "event" })}
                    >
                      +
                    </button>
                  </div>
                  {dailyEvents.length ? (
                    <ul className="item-list">
                      {dailyEvents.map((event) => (
                        <li className="item-row" key={event.id + ":" + event.start}>
                          <button className="item-text" onClick={() => edit(event)}>
                            <span className="agenda-time">
                              <i
                                style={{ backgroundColor: eventColor(event) }}
                                className={event.shared ? "shared-dot" : "event-dot"}
                              />
                              {eventPeriod(event)}
                              <small>{event.shared ? "우리" : "나"}</small>
                            </span>
                            <span className="agenda-title">{event.title}</span>
                            <span className="item-detail">
                              {event.location}
                              {event.repeat !== "none" && ` · ${repeatLabels[event.repeat]}`}
                            </span>
                            {event.memo && <span className="item-detail event-memo">{event.memo}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="empty">등록된 일정이 없습니다.</p>
                  )}
                </section>
                {!shared && (
                  <>
                    <section className="daily-section">
                      <div className="section-heading">
                        <h3>
                          <i className="task-dot" /> 할 일
                        </h3>
                        <button
                          className="icon-button small"
                          aria-label="할 일 추가"
                          onClick={() => setTarget({ kind: "task" })}
                        >
                          +
                        </button>
                      </div>
                      {dailyTasks.length ? (
                        taskList(dailyTasks)
                      ) : (
                        <p className="empty">이날이 마감일인 할 일이 없습니다.</p>
                      )}
                      {toggleError && (
                        <p className="form-error" role="alert">
                          {toggleError}
                        </p>
                      )}
                    </section>
                    <section className="daily-section">
                      <div className="section-heading">
                        <h3>
                          <i className="journal-dot" /> 하루 기록
                        </h3>
                        {!journal && (
                          <button
                            className="icon-button small"
                            aria-label="하루 기록 작성"
                            onClick={() => setTarget({ kind: "journal" })}
                          >
                            +
                          </button>
                        )}
                      </div>
                      {journal ? (
                        <button className="journal-entry" onClick={() => edit(journal)}>
                          {journal.body}
                        </button>
                      ) : (
                        <p className="empty">작성한 기록이 없습니다.</p>
                      )}
                    </section>
                  </>
                )}
              </aside>
            </div>
          </>
        ) : (
          <>
            <div className="workspace-header">
              <h1>{view === "tasks" ? "할 일" : "메모장"}</h1>
              <button
                className="primary-button"
                onClick={() => setTarget({ kind: view === "tasks" ? "task" : "note" })}
              >
                {view === "tasks" ? "＋ 할 일 추가" : "＋ 메모 작성"}
              </button>
            </div>
            {view === "tasks" ? (
              <TaskWorkspace
                tasks={records.tasks}
                today={today}
                list={taskView}
                select={setTaskView}
                render={taskList}
                error={toggleError}
                project={project}
                chooseProject={setProject}
              />
            ) : records.notes.length ? (
              <ul className="notes-grid">
                {records.notes.map((note) => (
                  <li className="panel" key={note.id}>
                    <button className="note-card" onClick={() => edit(note)}>
                      <small className={note.shared ? "together" : "personal"}>{note.shared ? "우리" : "나"}</small>
                      <strong>{note.title}</strong>
                      <span>{note.body}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <section className="panel collection-panel">
                <p className="empty">작성한 메모가 없습니다.</p>
              </section>
            )}
          </>
        )}
      </main>
      {target && (
        <Editor
          colors={current}
          active={active}
          shared={target.item ? !!target.item.shared : shared}
          target={target}
          date={date}
          defaultDue={view === "tasks" ? "" : date}
          close={() => setTarget(null)}
          defaultWhen={view === "tasks" ? taskStart(taskView, today) : null}
          defaultProject={project}
          projects={[...new Set(records.tasks.map((t) => t.project).filter(Boolean))]}
          changed={(created) => {
            if (target.kind === "task" && !target.item && taskView === "completed") setTaskView("all");
            setTarget(null);
            if (created) {
              const destination = scope === "all" ? "all" : created.shared ? "shared" : "private";
              if (view !== "calendar" || created.date !== date || destination !== scope) {
                router.push(baseHref(created.date) + "&scope=" + destination);
                return;
              }
            }
            router.refresh();
          }}
        />
      )}
    </>
  );
}
