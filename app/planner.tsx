"use client";

import { Icon, Brand } from "./icons";
import { Notes } from "./notes";
import { colorRing, palette } from "../lib/colors";
import { MonthPicker, SwipeCalendar, weekLayout } from "./month";

import { TaskRows } from "./task-order";
import { TaskWorkspace, taskStart } from "./tasks";
import { Account } from "./account";
import type { Scope } from "../lib/records";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { startTransition, useCallback, useEffect, useRef, useOptimistic, useState, useTransition } from "react";
import { addDays, isDate, moveMonth } from "../lib/calendar";
import { holidayOn } from "../lib/holidays";
import {
  eventPeriod,
  eventsOn,
  repeatLabels,
  type RecordItem,
  type Records,
  type Task,
} from "../lib/records";
import { type TaskList } from "../lib/task-lists";
import { changeRecord, Editor, type EditTarget } from "./editor";

const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
const navigation = [
  { view: "calendar", name: "캘린더", icon: "cal" },
  { view: "tasks", name: "할 일", icon: "task" },
  { view: "notes", name: "메모장", icon: "note" },
] as const;
type View = (typeof navigation)[number]["view"];

function baseHref(date: string, view: View = "calendar") {
  return `/?date=${date}${view === "calendar" ? "" : `&view=${view}`}`;
}

function dateLabel(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const weekday = weekdays[new Date(date + "T00:00:00Z").getUTCDay()];
  return { month: `${year}년 ${month}월`, day: `${month}월 ${day}일`, weekday: `${weekday}요일` };
}

export function Planner({
  initialList,
  date: pageDate,
  today,
  view,
  records,
  scope,
  name,
  active,
  partner,
}: {
  initialList: TaskList;
  scope: Scope;
  name: string;
  active: boolean;
  partner?: boolean | null;
  date: string;
  today: string;
  view: Exclude<View, "inbox">;
  records: Records;
}) {
  const [query, setQuery] = useState("");
  // 같은 달 안의 날짜 선택은 서버를 다시 거치지 않고 주소(history.pushState)만 바꾼다.
  // 그 달의 기록은 이미 받아 두었으므로 선택 표시와 상세 패널이 탭 즉시 바뀐다.
  const urlDate = useSearchParams().get("date");
  const date = isDate(urlDate) && urlDate.startsWith(pageDate.slice(0, 7)) ? urlDate : pageDate;
  const shared = scope === "shared";
  const href = (date: string, view: View = "calendar") =>
    view === "notes" ? baseHref(date, view) : baseHref(date, view) + "&scope=" + scope;
  const router = useRouter();
  const [target, setEditTarget] = useState<EditTarget | null>(null);
  // 편집 창을 연 순간의 날짜를 고정한다. 같은 달 날짜 이동은 화면을 새로 만들지 않으므로,
  // 편집 중 뒤로 가기로 선택 날짜가 바뀌어도 다른 날짜에 저장되지 않게 한다.
  const setTarget = (next: EditTarget | null) => setEditTarget(next && { ...next, date: next.date ?? date });
  const [taskView, setTaskView] = useState<TaskList>(initialList);
  const [toggleError, setToggleError] = useState("");
  const [isToggling, startToggle] = useTransition();
  const [pendingTask, showTask] = useOptimistic<Task | null>(null);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setTarget은 date에 따라 바뀐다.
  }, [view, target, date]);
  const label = dateLabel(date);
  const holiday = holidayOn(date);
  const dailyEvents = eventsOn(records.events, date);
  const dailyTasks = records.tasks.filter((task) => task.due === date);

  const journal = records.journals.find((record) => record.date === date);

  const pendingDate = useRef<{ day: string; timer: number } | null>(null);
  useEffect(
    () => () => {
      window.clearTimeout(pendingDate.current?.timer);
      pendingDate.current = null;
    },
    // 같은 달 안에서 날짜만 바뀔 때는 두 번째 탭을 기다리는 상태를 유지해야 하므로 pageDate 기준으로 정리한다.
    [target, pageDate],
  );
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  // 같은 달 날짜 선택은 서버를 거치지 않으므로, 배우자가 바꾼 공동 일정 등은
  // 화면에 다시 돌아오거나 날짜를 고를 때 1분이 지났으면 백그라운드에서 받아 온다.
  const loadedAt = useRef(0);
  useEffect(() => {
    loadedAt.current = Date.now();
  }, [records]);
  const refreshIfStale = useCallback(() => {
    if (Date.now() - loadedAt.current < 60_000) return;
    loadedAt.current = Date.now();
    startTransition(() => router.refresh());
  }, [router]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshIfStale();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refreshIfStale]);

  function edit(item: RecordItem, focusComment = false) {
    setTarget({ kind: item.kind, item, focusComment });
  }

  function updateTask(
    task: Task,
    change: Pick<Task, "when"> | Pick<Task, "completed"> | Pick<Task, "checklist">,
  ) {
    setToggleError("");
    startToggle(async () => {
      const updated = { ...task, ...change };
      showTask(updated);
      try {
        await changeRecord("PUT", updated);
        startToggle(() => router.refresh());
      } catch (failure) {
        setToggleError(failure instanceof Error ? failure.message : "할 일을 변경하지 못했습니다.");
      }
    });
  }

  function saveOrder(tasks: Task[], show: () => void) {
    setToggleError("");
    startToggle(async () => {
      show();
      try {
        await changeRecord("PUT", {
          kind: "task",
          action: "reorder",
          order: tasks.map(({ id, version }) => ({ id, version })),
        });
        startToggle(() => router.refresh());
      } catch (failure) {
        setToggleError(failure instanceof Error ? failure.message : "순서를 저장하지 못했습니다.");
      }
    });
  }

  function taskList(tasks: Task[]) {
    return (
      <TaskRows tasks={tasks} disabled={isToggling} save={view === "tasks" ? saveOrder : undefined}>
        {(saved, press) => {
          const task = pendingTask?.id === saved.id ? pendingTask : saved;
          const open = expanded.has(task.id);
          const completed = task.completed;
          return (
            <>
              <div className="item-row">
                <input
                  className="task-check"
                  aria-label={`${task.title} 완료`}
                  type="checkbox"
                  checked={completed}
                  disabled={isToggling}
                  onChange={() => updateTask(task, { completed: !task.completed })}
                />
                <button
                  className={`item-text ${completed ? "completed" : ""}`}
                  {...press}
                  aria-expanded={open}
                  aria-controls={open ? "details-" + task.id : undefined}
                  onClick={(e) => {
                    if (e.detail >= 2) return;
                    const next = new Set(expanded);
                    if (open) next.delete(task.id);
                    else next.add(task.id);
                    setExpanded(next);
                  }}
                  onDoubleClick={() => edit(task)}
                  disabled={pendingTask?.id === task.id}
                >
                  <span className="task-label" title={task.title}>
                    {task.title}
                  </span>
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
                  {view === "tasks" && task.due && (
                    <span className={task.due < today && !completed ? "item-detail overdue" : "item-detail"}>
                      {task.due === today
                        ? "오늘 마감"
                        : `${task.due < today && !completed ? "기한 지남" : "마감"} ${task.due}`}
                    </span>
                  )}
                </button>
              </div>
              {open && (
                <div className="task-preview" id={"details-" + task.id}>
                  {task.memo && <p>{task.memo}</p>}
                  {!task.memo && !task.checklist.length && (
                    <p className="muted">메모와 체크 항목이 없습니다.</p>
                  )}
                  {task.checklist.map((entry, i) => (
                    <label key={i}>
                      <input
                        type="checkbox"
                        checked={entry.done}
                        disabled={isToggling}
                        onChange={() =>
                          updateTask(task, {
                            checklist: task.checklist.map((value, index) =>
                              i === index ? { ...value, done: !value.done } : value,
                            ),
                          })
                        }
                      />
                      <span>{entry.title}</span>
                    </label>
                  ))}
                  <button disabled={pendingTask?.id === task.id} onClick={() => edit(task)}>
                    수정
                  </button>
                </div>
              )}
            </>
          );
        }}
      </TaskRows>
    );
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link className="brand" href={href(today)}>
            <Brand />
          </Link>
          <nav aria-label="주 메뉴">
            {navigation.map((item) => (
              <Link
                key={item.view}
                href={
                  shared && item.view === "tasks"
                    ? baseHref(date, "tasks") + "&scope=all"
                    : href(date, item.view)
                }
                aria-current={view === item.view ? "page" : undefined}
              >
                <Icon name={item.icon} />
                {item.name}
              </Link>
            ))}
          </nav>
          <Account name={name} partner={partner} />
        </div>
      </header>
      <main className="workspace">
        {view === "calendar" ? (
          <>
            <h1 className="sr-only">캘린더</h1>
            <div className="month-bar">
              <MonthPicker today={today} date={date} label={label.month} href={href} />
              <div className="month-controls">
                {isDate(previous) && (
                  <Link className="icon-button" aria-label="이전 달" href={href(previous)}>
                    <Icon name="left" />
                  </Link>
                )}
                <Link className="secondary-button today-button" href={href(today)}>
                  오늘
                </Link>
                {isDate(next) && (
                  <Link className="icon-button" aria-label="다음 달" href={href(next)}>
                    <Icon name="right" />
                  </Link>
                )}
              </div>
              <div className="spaces">
                {(["all", "private", "shared"] as const).map(
                  (option, i) =>
                    (active || option === "private") && (
                      <Link
                        key={option}
                        aria-current={scope === option ? "page" : undefined}
                        href={baseHref(date) + "&scope=" + option}
                      >
                        {["전체", "내 공간", "우리 공간"][i]}
                      </Link>
                    ),
                )}
              </div>
              <button
                className="primary-button create"
                aria-label="＋ 일정 추가"
                aria-keyshortcuts="N"
                onClick={() => setTarget({ kind: "event" })}
              >
                <Icon name="plus" />
                <span>일정 추가</span>
              </button>
            </div>
            <div className="calendar-layout">
              <section className="panel calendar-panel" aria-labelledby="calendar-month">
                <div className="weekdays">
                  {weekdays.map((day) => (
                    <span key={day}>{day}</span>
                  ))}
                </div>
                <SwipeCalendar
                  previous={isDate(previous) ? href(previous) : ""}
                  next={isDate(next) ? href(next) : ""}
                >
                  {Array.from({ length: days.length / 7 }, (_, index) => {
                    const week = days.slice(index * 7, index * 7 + 7);
                    const { byDay, extra, bars } = weekLayout(week, month, records.events);
                    return (
                      <div
                        key={week[0]}
                        className={
                          week.some((day) => holidayOn(day)) ? "calendar-week has-holiday" : "calendar-week"
                        }
                      >
                        {week.map((day, col) => {
                          const inMonth = day.startsWith(month);
                          const dayEvents = byDay[col];
                          const hasTasks = inMonth && records.tasks.some((task) => task.due === day);
                          const hasJournal =
                            inMonth && records.journals.some((record) => record.date === day);
                          const { day: displayDay, weekday } = dateLabel(day);
                          const dayHoliday = holidayOn(day);
                          const description = [
                            dayHoliday,
                            dayEvents.length
                              ? `일정 ${dayEvents.length}건, ${dayEvents.map((e) => e.title).join(", ")}`
                              : "",
                            hasTasks ? "할 일" : "",
                            hasJournal ? "하루 기록" : "",
                          ].filter(Boolean);
                          return (
                            <Link
                              className={`day-cell ${inMonth ? "" : "outside"} ${day === date ? "selected" : ""} ${day === today ? "current" : ""} ${dayHoliday ? "holiday" : ""}`}
                              key={day}
                              href={href(day)}
                              onClick={(e) => {
                                if (e.detail === 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
                                  return;
                                e.preventDefault();
                                window.clearTimeout(pendingDate.current?.timer);
                                if (pendingDate.current?.day === day) {
                                  pendingDate.current = null;
                                  setTarget({ kind: "event", date: day });
                                } else if (inMonth) {
                                  // 같은 달은 즉시 선택하고, 350ms 안의 두 번째 탭은 일정 추가로 받는다.
                                  if (day !== date) window.history.pushState(null, "", href(day));
                                  refreshIfStale();
                                  pendingDate.current = {
                                    day,
                                    timer: window.setTimeout(() => {
                                      pendingDate.current = null;
                                    }, 350),
                                  };
                                } else {
                                  // 다른 달은 서버에서 새 달을 받아야 하므로 두 번째 탭을 기다린 뒤 이동한다.
                                  pendingDate.current = {
                                    day,
                                    timer: window.setTimeout(() => {
                                      pendingDate.current = null;
                                      router.push(href(day));
                                    }, 350),
                                  };
                                }
                              }}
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
                                {hasTasks && <i className="task-dot" />}
                                {hasJournal && <i className="journal-dot" />}
                              </span>
                              {extra[col] > 0 && <span className="extra-count">+{extra[col]}</span>}
                            </Link>
                          );
                        })}
                        <div className="week-bars" aria-hidden="true">
                          {bars.map(({ event, first, last, row }) => (
                            <span
                              className={event.shared ? "cell-title together" : "cell-title personal"}
                              key={event.id + event.start}
                              style={{
                                boxShadow: colorRing(event.color),
                                color:
                                  event.color == null
                                    ? undefined
                                    : `light-dark(${palette[event.color].ink}, ${palette[event.color].night})`,
                                borderLeftColor: event.color == null ? undefined : palette[event.color].fill,
                                backgroundColor:
                                  event.color == null
                                    ? undefined
                                    : `color-mix(in srgb, ${palette[event.color].fill} 16%, var(--surface))`,
                                gridColumn: first + 1 + " / " + (last + 2),
                                gridRow: row + 1,
                              }}
                            >
                              {event.title}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </SwipeCalendar>
                {!shared && (
                  <div className="legend" aria-hidden="true">
                    <span>
                      <i className="task-dot" /> 할 일
                    </span>
                    <span>
                      <i className="journal-dot" /> 하루 기록
                    </span>
                  </div>
                )}
              </section>
              <aside
                className={shared ? "panel daily-panel shared-only" : "panel daily-panel"}
                aria-labelledby="selected-date"
              >
                <div className="daily-heading">
                  <h2 id="selected-date">
                    {label.day} {label.weekday}
                  </h2>
                  {date === today && <small>오늘</small>}
                  {holiday && <p className="holiday-name">{holiday}</p>}
                </div>
                <section className="daily-section">
                  <div className="section-heading">
                    <h3>
                      일정 <small>{dailyEvents.length}</small>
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
                            <span className="agenda-time">{eventPeriod(event)}</span>
                            <i
                              style={{
                                backgroundColor: event.color == null ? undefined : palette[event.color].fill,
                                boxShadow: colorRing(event.color),
                              }}
                              className={event.shared ? "shared-dot" : "event-dot"}
                            />
                            <span>
                              <span className="agenda-title">{event.title}</span>
                              <span className="item-detail">
                                {[
                                  event.location,
                                  event.repeat !== "none" && repeatLabels[event.repeat],
                                  event.shared ? "우리" : "나",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                              {event.memo && <span className="item-detail event-memo">{event.memo}</span>}
                            </span>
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
                          할 일 <small>{dailyTasks.length}</small>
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
                        <h3>하루 기록</h3>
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
              <label className="search">
                <Icon name="find" />
                <input
                  type="search"
                  aria-label={view === "tasks" ? "할 일 검색" : "메모 검색"}
                  placeholder={view === "tasks" ? "할 일 검색 · 완료 포함" : "메모 검색"}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <button
                className="primary-button create"
                aria-label={view === "tasks" ? "＋ 할 일 추가" : "＋ 메모 작성"}
                aria-keyshortcuts="N"
                onClick={() => setTarget({ kind: view === "tasks" ? "task" : "note" })}
              >
                <Icon name="plus" />
                <span>{view === "tasks" ? "할 일 추가" : "메모 작성"}</span>
              </button>
            </div>
            {view === "tasks" ? (
              <TaskWorkspace
                query={query}
                setQuery={setQuery}
                tasks={records.tasks}
                today={today}
                list={taskView}
                select={setTaskView}
                render={taskList}
                error={toggleError}
              />
            ) : (
              <Notes key={query} notes={records.notes} query={query} edit={edit} />
            )}
          </>
        )}
      </main>
      {target && (
        <Editor
          active={active}
          shared={target.item ? !!target.item.shared : shared}
          target={target}
          date={target.date ?? date}
          defaultDue={view === "tasks" ? "" : (target.date ?? date)}
          close={() => setTarget(null)}
          defaultWhen={view === "tasks" ? taskStart(taskView, today) : today}

          projects={[...new Set(records.tasks.map((t) => t.project).filter(Boolean))]}
          changed={(created) => {
            if (target.kind === "note" && !target.item) setQuery("");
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
