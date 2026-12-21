"use client";

import { useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { isDate } from "../lib/calendar";
import { eventsOn, type Event } from "../lib/records";

export function MonthPicker({
  date,
  label,
  today,
  href,
}: {
  date: string;
  label: string;
  today: string;
  href: (date: string) => string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [year, setYear] = useState(date.slice(0, 4));
  const router = useRouter();
  function go(day: string) {
    dialog.current?.close();
    router.push(href(day));
  }
  return (
    <>
      <h2 id="calendar-month">
        <button
          className="month-trigger"
          aria-haspopup="dialog"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const panel = dialog.current!;
            setYear(date.slice(0, 4));
            panel.style.setProperty("--anchor-x", box.left + "px");
            panel.style.setProperty("--anchor-y", box.bottom + 8 + "px");
            panel.showModal();
          }}
        >
          {label}
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </h2>
      <dialog
        className="month-picker"
        aria-label="연월 이동"
        ref={dialog}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <div className="picker-body">
          <div className="picker-year">
            <button aria-label="이전 해" disabled={+year <= 1000} onClick={() => setYear(String(+year - 1))}>
              ‹
            </button>
            <label>
              <input
                aria-label="연도"
                inputMode="numeric"
                maxLength={4}
                value={year}
                onFocus={(e) => e.target.select()}
                onChange={(e) => setYear(e.target.value.replace(/\D/g, ""))}
              />
              년
            </label>
            <button aria-label="다음 해" disabled={+year >= 9999} onClick={() => setYear(String(+year + 1))}>
              ›
            </button>
          </div>
          <div className="months">
            {Array.from({ length: 12 }, (_, i) => {
              const month = year + "-" + String(i + 1).padStart(2, "0");
              const target = month + "-01";
              return (
                <button
                  key={i}
                  disabled={!isDate(target)}
                  aria-pressed={date.startsWith(month)}
                  aria-current={today.startsWith(month) ? "date" : undefined}
                  onClick={() => go(target)}
                >
                  {i + 1}월
                </button>
              );
            })}
          </div>
          <footer>
            <button onClick={() => go(today)}>이번 달로 이동</button>
            <button onClick={() => dialog.current?.close()}>닫기</button>
          </footer>
        </div>
      </dialog>
    </>
  );
}

export function SwipeCalendar({
  children,
  previous,
  next,
}: {
  children: ReactNode;
  previous: string;
  next: string;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const router = useRouter();
  return (
    <div
      className="calendar-grid"
      onTouchStart={(e) => {
        const t = e.touches[0];
        start.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
      }}
      onTouchCancel={() => {
        start.current = null;
      }}
      onTouchEnd={(e) => {
        const origin = start.current;
        start.current = null;
        if (!origin || e.touches.length) return;
        const t = e.changedTouches[0],
          dx = t.clientX - origin.x;
        if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(t.clientY - origin.y) * 1.6) return;
        const url = dx < 0 ? next : previous;
        if (url) router.push(url);
      }}
    >
      {children}
    </div>
  );
}

// 주 단위로 겹치지 않는 두 줄을 배정한다. 긴 일정부터 배치해 중간에 끊기지 않게 한다.
export function weekLayout(days: string[], month: string, events: Event[]) {
  const byDay = days.map((day) => (day.startsWith(month) ? eventsOn(events, day) : []));
  const spans = new Map<Event, { event: Event; first: number; last: number }>();
  byDay.forEach((items, i) =>
    items.forEach((event) => {
      const span = spans.get(event);
      if (span) span.last = i;
      else spans.set(event, { event, first: i, last: i });
    }),
  );
  const occupied = [-1, -1];
  const extra = byDay.map(() => 0);
  const bars = [];
  for (const span of [...spans.values()].sort((a, b) => a.first - b.first || b.last - a.last)) {
    const row = occupied.findIndex((end) => end < span.first);
    if (row === -1) {
      for (let i = span.first; i <= span.last; i++) extra[i]++;
    } else {
      occupied[row] = span.last;
      bars.push({ ...span, row });
    }
  }
  return { byDay, extra, bars };
}
