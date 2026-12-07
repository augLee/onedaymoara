"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { addDays, isDate, moveMonth } from "../lib/calendar";
import { holidayOn } from "../lib/holidays";
import { eventPeriod, eventsOn, repeatLabels, type RecordItem, type Records, type Task, type View } from "../lib/records";
import { taskLists, tasksForList, type TaskList } from "../lib/task-lists";
import { changeRecord, Editor, type EditTarget } from "./editor";

const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
const navigation: { view: View; name: string; icon: string }[] = [
  { view: "calendar", name: "캘린더", icon: "▦" },
  { view: "tasks", name: "할 일", icon: "☑" },
  { view: "notes", name: "메모장", icon: "▱" },
];

function href(date: string, view: View = "calendar") {
  return `/?date=${date}${view === "calendar" ? "" : `&view=${view}`}`;
}

function dateLabel(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const weekday = weekdays[new Date(date + "T00:00:00Z").getUTCDay()];
  return { month: `${year}년 ${month}월`, day: `${month}월 ${day}일`, weekday: `${weekday}요일` };
}

export function Planner({ date, today, view, records }: {
  date: string; today: string; view: Exclude<View, "inbox">; records: Records;
}) {
  const router = useRouter();
  const [target, setTarget] = useState<EditTarget | null>(null);
  const [taskView, setTaskView] = useState<TaskList>("all");
  const [toggleError, setToggleError] = useState("");
  const [isToggling, startToggle] = useTransition();
  const [completion, showCompletion] = useOptimistic<{ id: string; completed: boolean } | null>(null);
  const month = date.slice(0, 7);
  const first = moveMonth(date, 0);
  const previous = moveMonth(date, -1);
  const next = moveMonth(date, 1);
  const days = Array.from({ length: 42 }, (_, index) =>
    addDays(first, index - new Date(first + "T00:00:00Z").getUTCDay()));
  const label = dateLabel(date);
  const holiday = holidayOn(date);
  const dailyEvents = eventsOn(records.events, date);
  const dailyTasks = records.tasks.filter((task) => task.due === date);
  const visibleTasks = view === "tasks" ? tasksForList(records.tasks, taskView, today) : [];
  const journal = records.journals.find((record) => record.date === date);

  function edit(item: RecordItem) {
    setTarget({ kind: item.kind, item });
  }

  function toggle(task: Task) {
    setToggleError("");
    startToggle(async () => {
      const completed = !task.completed;
      showCompletion({ id: task.id, completed });
      try {
        await changeRecord("PUT", { ...task, completed });
        startToggle(() => router.refresh());
      } catch (failure) {
        setToggleError(failure instanceof Error ? failure.message : "완료 상태를 바꾸지 못했습니다.");
      }
    });
  }

  function taskList(tasks: Task[]) {
    return <ul className="item-list">{tasks.map((task) => {
      const completed = completion?.id === task.id ? completion.completed : task.completed;
      return <li className="item-row" key={task.id}>
        <input className="task-check" aria-label={`${task.title} 완료`} type="checkbox"
          checked={completed} disabled={isToggling} onChange={() => toggle(task)} />
        <button className={`item-text ${completed ? "completed" : ""}`} onClick={() => edit(task)}>
          <span>{task.title}</span>
          {view === "tasks" && (task.when || task.due) && <span className="item-detail">
            {[
              task.when === "someday" ? "언젠가" : task.when ? `시작 ${task.when}` : "",
              task.due === today ? "오늘 마감" : task.due ? `마감 ${task.due}` : "",
            ].filter(Boolean).join(" · ")}
          </span>}
        </button>
      </li>;
    })}</ul>;
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link className="brand" href={href(today)}><span className="brand-mark" aria-hidden="true" />하루모아</Link>
          <nav aria-label="주 메뉴">
            {navigation.map((item) => <Link key={item.view} href={href(date, item.view)}
              aria-current={view === item.view ? "page" : undefined}>
              <span aria-hidden="true">{item.icon}</span>{item.name}
            </Link>)}
          </nav>
        </div>
      </header>
      <main className="workspace">
        {view === "calendar" ? <>
          <div className="workspace-header">
            <h1>캘린더</h1>
            <button className="primary-button" onClick={() => setTarget({ kind: "event" })}>＋ 일정 추가</button>
          </div>
          <div className="calendar-layout">
            <section className="panel calendar-panel" aria-labelledby="calendar-month">
              <div className="month-bar">
                <h2 id="calendar-month">{label.month}</h2>
                <div className="month-controls">
                  <Link className="secondary-button today-button" href={href(today)}>오늘</Link>
                  {isDate(previous) && <Link className="icon-button" aria-label="이전 달" href={href(previous)}>‹</Link>}
                  {isDate(next) && <Link className="icon-button" aria-label="다음 달" href={href(next)}>›</Link>}
                </div>
              </div>
              <div className="weekdays">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
              <div className="calendar-grid">
                {days.map((day) => {
                  const inMonth = day.startsWith(month);
                  const dayEvents = inMonth ? eventsOn(records.events, day) : [];
                  const hasTasks = inMonth && records.tasks.some((task) => task.due === day);
                  const hasJournal = inMonth && records.journals.some((record) => record.date === day);
                  const { day: displayDay, weekday } = dateLabel(day);
                  const dayHoliday = holidayOn(day);
                  const description = [dayHoliday, dayEvents.length ? `일정 ${dayEvents.length}건` : "", hasTasks ? "할 일" : "", hasJournal ? "하루 기록" : ""].filter(Boolean);
                  return <Link className={`day-cell ${inMonth ? "" : "outside"} ${day === date ? "selected" : ""} ${day === today ? "current" : ""} ${dayHoliday ? "holiday" : ""}`}
                    key={day} href={href(day)} prefetch={false} aria-current={day === date ? "date" : undefined}
                    aria-label={`${displayDay} ${weekday}${description.length ? ", " + description.join(", ") : ""}`}>
                    <span className="day-number">{Number(day.slice(-2))}</span>
                    {dayHoliday && <span className="holiday-name cell-holiday" title={dayHoliday}>{dayHoliday}</span>}
                    <span className="cell-dots" aria-hidden="true">
                      {dayEvents.length > 0 && <i className="event-dot" />}
                      {hasTasks && <i className="task-dot" />}
                      {hasJournal && <i className="journal-dot" />}
                    </span>
                    {dayEvents[0] && <span className="cell-title" aria-hidden="true">{dayEvents[0].title}
                      {dayEvents.length > 1 && <span className="extra-count"> +{dayEvents.length - 1}</span>}
                    </span>}
                  </Link>;
                })}
              </div>
              <div className="legend" aria-hidden="true">
                <span><i className="event-dot" /> 일정</span>
                <span><i className="task-dot" /> 할 일</span>
                <span><i className="journal-dot" /> 하루 기록</span>
              </div>
            </section>
            <aside className="panel daily-panel" aria-labelledby="selected-date">
              <div className="daily-heading">
                <span className="muted">{label.weekday}{date === today ? " (오늘)" : ""}</span>
                <h2 id="selected-date">{label.day}</h2>
                {holiday && <p className="holiday-name">{holiday}</p>}
              </div>
              <section className="daily-section">
                <div className="section-heading"><h3><i className="event-dot" /> 일정</h3>
                  <button className="icon-button small" aria-label="선택한 날짜에 일정 추가" onClick={() => setTarget({ kind: "event" })}>+</button></div>
                {dailyEvents.length ? <ul className="item-list">{dailyEvents.map((event) => (
                  <li className="item-row" key={event.id + ":" + event.start}><button className="item-text" onClick={() => edit(event)}>
                    {event.title}<span className="item-detail">{eventPeriod(event)}{event.repeat !== "none" && ` · ${repeatLabels[event.repeat]}`}</span>
                    {event.memo && <span className="item-detail event-memo">{event.memo}</span>}
                  </button></li>
                ))}</ul> : <p className="empty">등록된 일정이 없습니다.</p>}
              </section>
              <section className="daily-section">
                <div className="section-heading"><h3><i className="task-dot" /> 할 일</h3>
                  <button className="icon-button small" aria-label="할 일 추가" onClick={() => setTarget({ kind: "task" })}>+</button></div>
                {dailyTasks.length ? taskList(dailyTasks) : <p className="empty">이날이 마감일인 할 일이 없습니다.</p>}
                {toggleError && <p className="form-error" role="alert">{toggleError}</p>}
              </section>
              <section className="daily-section">
                <div className="section-heading"><h3><i className="journal-dot" /> 하루 기록</h3>
                  {!journal && <button className="icon-button small" aria-label="하루 기록 작성" onClick={() => setTarget({ kind: "journal" })}>+</button>}</div>
                {journal ? <button className="journal-entry" onClick={() => edit(journal)}>{journal.body}</button>
                  : <p className="empty">작성한 기록이 없습니다.</p>}
              </section>
            </aside>
          </div>
        </> : <>
          <div className="workspace-header">
            <h1>{view === "tasks" ? "할 일" : "메모장"}</h1>
            <button className="primary-button" onClick={() => setTarget({ kind: view === "tasks" ? "task" : "note" })}>
              {view === "tasks" ? "＋ 할 일 추가" : "＋ 메모 작성"}
            </button>
          </div>
          {view === "tasks" ? <div className="task-sections">
            <div className="task-filters" role="group" aria-label="할 일 보기">
              {(Object.keys(taskLists) as TaskList[]).map((list) => (
                <button type="button" className="secondary-button" key={list} aria-pressed={taskView === list}
                  onClick={() => setTaskView(list)}>{taskLists[list]}</button>
              ))}
            </div>
            {toggleError && <p className="form-error" role="alert">{toggleError}</p>}
            <section className="panel collection-panel" aria-labelledby="open-tasks">
              <h2 id="open-tasks">{taskView === "all" ? "할 일 목록" : taskView === "completed" ? "완료한 할 일" : taskLists[taskView]}</h2>
              {visibleTasks.length ? taskList(visibleTasks) : <p className="empty">이 목록에 할 일이 없습니다.</p>}
            </section>
          </div> : records.notes.length ? <ul className="notes-grid">
            {records.notes.map((note) => <li className="panel" key={note.id}>
              <button className="note-card" onClick={() => edit(note)}>
                <strong>{note.title}</strong><span>{note.body}</span>
              </button>
            </li>)}
          </ul> : <section className="panel collection-panel"><p className="empty">작성한 메모가 없습니다.</p></section>}
        </>}
      </main>
      {target && <Editor target={target} date={date} defaultDue={view === "tasks" ? "" : date} close={() => setTarget(null)}
        defaultWhen={view === "tasks" && taskView === "today" ? today
          : view === "tasks" && taskView === "upcoming" ? addDays(today, 1)
          : view === "tasks" && taskView === "someday" ? "someday" : null}
        changed={() => { setTarget(null); router.refresh(); }} />}
    </>
  );
}
